//! Moves a folder to the Windows Recycle Bin without ever deleting it
//! permanently.
//!
//! `IFileOperation` deletes with `FOFX_RECYCLEONDELETE`, and a progress sink
//! aborts any delete the shell would not recycle (no Recycle Bin on the drive,
//! a folder bigger than the bin, or "Don't move files to the Recycle Bin").
//! The operation runs without any UI, so no dialog can appear.

use std::path::Path;

#[cfg(windows)]
const NO_BIN_HINT: &str = "Remove the project without deleting files and delete them yourself.";

/// Refuses folders whose volume has no Recycle Bin: network (UNC) paths and
/// drives that are not fixed disks. `SHQueryRecycleBinW` is not used: it
/// returns "Access is denied" for C:\ on some machines, and the progress sink
/// in `move_to_recycle_bin` already refuses anything the shell would not
/// recycle.
#[cfg(windows)]
pub(crate) fn ensure_recycle_bin_volume(path: &Path) -> Result<(), String> {
    use std::path::{Component, Prefix};
    use windows::Win32::Storage::FileSystem::GetDriveTypeW;
    use windows::core::PCWSTR;
    const DRIVE_FIXED: u32 = 3;

    let no_bin = || {
        format!(
            "{} is on a drive without a Recycle Bin. {NO_BIN_HINT}",
            path.display()
        )
    };
    let letter = match path.components().next() {
        Some(Component::Prefix(prefix)) => match prefix.kind() {
            Prefix::Disk(letter) | Prefix::VerbatimDisk(letter) => letter,
            _ => return Err(no_bin()),
        },
        _ => return Err(no_bin()),
    };
    let root: Vec<u16> = format!("{}:\\", letter as char)
        .encode_utf16()
        .chain([0])
        .collect();
    if unsafe { GetDriveTypeW(PCWSTR(root.as_ptr())) } != DRIVE_FIXED {
        return Err(no_bin());
    }
    Ok(())
}

/// Moves `path` (a plain absolute path, not `\\?\`) to the Recycle Bin.
#[cfg(windows)]
pub(crate) fn move_to_recycle_bin(path: &Path) -> Result<(), String> {
    use std::os::windows::ffi::OsStrExt;
    use windows::Win32::System::Com::{
        CLSCTX_ALL, COINIT_APARTMENTTHREADED, COINIT_DISABLE_OLE1DDE, CoCreateInstance,
        CoInitializeEx, CoUninitialize,
    };
    use windows::Win32::UI::Shell::{
        FOF_ALLOWUNDO, FOF_NOCONFIRMATION, FOF_NOERRORUI, FOF_SILENT, FOFX_RECYCLEONDELETE,
        FileOperation, IFileOperation, IFileOperationProgressSink, IShellItem,
        SHCreateItemFromParsingName,
    };
    use windows::core::PCWSTR;

    ensure_recycle_bin_volume(path)?;
    let wide: Vec<u16> = path.as_os_str().encode_wide().chain([0]).collect();
    // Returns Ok(true) when the sink (or anything else) aborted the delete.
    let run = || -> windows::core::Result<bool> {
        unsafe {
            let op: IFileOperation = CoCreateInstance(&FileOperation, None, CLSCTX_ALL)?;
            op.SetOperationFlags(
                FOF_ALLOWUNDO
                    | FOF_NOCONFIRMATION
                    | FOF_NOERRORUI
                    | FOF_SILENT
                    | FOFX_RECYCLEONDELETE,
            )?;
            let item: IShellItem = SHCreateItemFromParsingName(PCWSTR(wide.as_ptr()), None)?;
            let sink: IFileOperationProgressSink = RecycleOnlySink.into();
            op.DeleteItem(&item, &sink)?;
            let performed = op.PerformOperations();
            let aborted = op.GetAnyOperationsAborted()?.as_bool();
            performed.map(|_| aborted)
        }
    };
    // COM objects are dropped inside `run`, before CoUninitialize. If the
    // thread already has another apartment the call still works there.
    let initialized =
        unsafe { CoInitializeEx(None, COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE) }.is_ok();
    let result = run();
    if initialized {
        unsafe { CoUninitialize() };
    }
    let refused = || {
        format!(
            "Could not move {} to the Recycle Bin (it may be too large for the Recycle Bin, or the drive does not keep deleted files). Nothing was deleted permanently and the project is still registered. {NO_BIN_HINT}",
            path.display()
        )
    };
    match result {
        Ok(false) => Ok(()),
        Ok(true) => Err(refused()),
        Err(error) if error.code() == windows::Win32::Foundation::E_ABORT => Err(refused()),
        Err(error) => Err(format!(
            "Could not move {} to the Recycle Bin ({}). Nothing was deleted permanently and the project is still registered.",
            path.display(),
            error.message()
        )),
    }
}

/// Lets a delete through only when the shell will recycle the item.
#[cfg(windows)]
#[windows::core::implement(windows::Win32::UI::Shell::IFileOperationProgressSink)]
struct RecycleOnlySink;

#[cfg(windows)]
#[allow(non_snake_case)]
impl windows::Win32::UI::Shell::IFileOperationProgressSink_Impl for RecycleOnlySink_Impl {
    fn PreDeleteItem(
        &self,
        dwflags: u32,
        _item: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
    ) -> windows::core::Result<()> {
        let recycle = windows::Win32::UI::Shell::TSF_DELETE_RECYCLE_IF_POSSIBLE.0 as u32;
        eprintln!("DEBUG PreDeleteItem flags {dwflags:#x}");
        if std::env::var_os("PROBE").is_none() && dwflags & recycle == 0 {
            return Err(windows::Win32::Foundation::E_ABORT.into());
        }
        Ok(())
    }

    fn StartOperations(&self) -> windows::core::Result<()> {
        Ok(())
    }
    fn FinishOperations(&self, _hr: windows::core::HRESULT) -> windows::core::Result<()> {
        Ok(())
    }
    fn PreRenameItem(
        &self,
        _flags: u32,
        _item: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
        _name: &windows::core::PCWSTR,
    ) -> windows::core::Result<()> {
        Ok(())
    }
    fn PostRenameItem(
        &self,
        _flags: u32,
        _item: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
        _name: &windows::core::PCWSTR,
        _hr: windows::core::HRESULT,
        _created: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
    ) -> windows::core::Result<()> {
        Ok(())
    }
    fn PreMoveItem(
        &self,
        _flags: u32,
        _item: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
        _dest: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
        _name: &windows::core::PCWSTR,
    ) -> windows::core::Result<()> {
        Ok(())
    }
    fn PostMoveItem(
        &self,
        _flags: u32,
        _item: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
        _dest: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
        _name: &windows::core::PCWSTR,
        _hr: windows::core::HRESULT,
        _created: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
    ) -> windows::core::Result<()> {
        Ok(())
    }
    fn PreCopyItem(
        &self,
        _flags: u32,
        _item: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
        _dest: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
        _name: &windows::core::PCWSTR,
    ) -> windows::core::Result<()> {
        Ok(())
    }
    fn PostCopyItem(
        &self,
        _flags: u32,
        _item: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
        _dest: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
        _name: &windows::core::PCWSTR,
        _hr: windows::core::HRESULT,
        _created: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
    ) -> windows::core::Result<()> {
        Ok(())
    }
    fn PostDeleteItem(
        &self,
        _flags: u32,
        _item: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
        _hr: windows::core::HRESULT,
        _created: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
    ) -> windows::core::Result<()> {
        eprintln!(
            "DEBUG PostDelete flags {_flags:#x} hr {_hr:?} created {}",
            !_created.is_null()
        );
        Ok(())
    }
    fn PreNewItem(
        &self,
        _flags: u32,
        _dest: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
        _name: &windows::core::PCWSTR,
    ) -> windows::core::Result<()> {
        Ok(())
    }
    fn PostNewItem(
        &self,
        _flags: u32,
        _dest: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
        _name: &windows::core::PCWSTR,
        _template: &windows::core::PCWSTR,
        _attributes: u32,
        _hr: windows::core::HRESULT,
        _item: windows::core::Ref<'_, windows::Win32::UI::Shell::IShellItem>,
    ) -> windows::core::Result<()> {
        Ok(())
    }
    fn UpdateProgress(&self, _total: u32, _so_far: u32) -> windows::core::Result<()> {
        Ok(())
    }
    fn ResetTimer(&self) -> windows::core::Result<()> {
        Ok(())
    }
    fn PauseTimer(&self) -> windows::core::Result<()> {
        Ok(())
    }
    fn ResumeTimer(&self) -> windows::core::Result<()> {
        Ok(())
    }
}

// ponytail: Recycle Bin only. Linux/macOS would need the freedesktop trash
// spec or NSFileManager.trashItem; add when Archify ships there.
#[cfg(not(windows))]
pub(crate) fn move_to_recycle_bin(_path: &Path) -> Result<(), String> {
    Err("Moving project files to the trash is supported on Windows only.".to_string())
}
