# ARCHIFY — COMPLETE UI/UX DESIGN VISION

## A. PRODUCT IDENTITY AND DESIGN PHILOSOPHY

1. Archify must be a completely distinct desktop product, not PersonalCodingApp with a new colour palette.
2. The application must feel like a premium, professionally designed AI development environment.
3. The overall aesthetic must be modern, minimal, sophisticated, elegant, polished, and professional.
4. The product should have its own recognisable personality and visual identity.
5. Use Linear, Raycast, and Arc as quality references for design refinement, usability, and interaction quality.
6. Do not copy those products. Archify must have its own identity.
7. The interface must feel purpose-built for a Windows desktop application, not like a generic website inside a desktop window.
8. Every screen must feel like part of one cohesive product.
9. The application should communicate quality through layout, typography, spacing, proportions, interaction, and detail—not merely through colours.
10. Avoid generic AI-dashboard aesthetics, generic admin panels, and unfinished-looking interfaces.
11. Avoid unnecessary interface complexity.
12. Avoid adding visual elements simply to make screens appear more sophisticated.
13. Every component must have a clear purpose.
14. The first impression must be memorable and immediately communicate that Archify is a thoughtfully designed product.

## B. BRAND COLOURS AND VISUAL IDENTITY

15. Primary colour: black, approximately 60% of the palette.
16. Secondary colour: deep crimson red, approximately 25%.
17. Accent colour: champagne gold, approximately 5%.
18. Supporting colours: off-white and gray, approximately 10%.
19. Black should establish the application's visual foundation and depth.
20. Crimson red should communicate brand identity, focal points, important actions, and selected states.
21. Champagne gold should be used sparingly for refined highlights and signature details.
22. Off-white and gray should support readability, secondary information, and visual hierarchy.
23. Do not cover every component in red.
24. Red must be deliberate, not decorative noise.
25. Avoid excessive gradients, glowing effects, and unnecessarily aggressive red styling.
26. Maintain consistent colours across every screen and component.
27. The default application appearance must be Dark Red.
28. Provide a properly designed Light theme.
29. Light theme must be designed intentionally, not produced by simply inverting dark-theme colours.
30. Both themes must preserve Archify's identity and readability.
31. Application logo: a crimson-red capital A on a pure-black rounded square.
32. Use consistent branding across the application, window, taskbar, installer, and application icon.

## C. TYPOGRAPHY, SPACING AND DESIGN SYSTEM

33. Use modern, readable typography.
34. Establish a clear hierarchy between page titles, section headings, descriptions, labels, metadata, and technical information.
35. Provide three font-size presets: Small (S), Medium (M), and Large (L).
36. Provide three interface-density presets: Compact, Comfortable, and Focus.
37. Compact mode should use space efficiently.
38. Comfortable mode should provide balanced spacing and readability.
39. Focus mode should reduce distractions and prioritise active work.
40. Maintain consistent spacing throughout the application.
41. Use intentional margins, padding, gaps, alignment, and component proportions.
42. Avoid cramped layouts.
43. Avoid unnecessarily large empty spaces.
44. Avoid inconsistent typography and arbitrary component sizing.
45. Establish reusable design tokens for colour, spacing, typography, borders, radii, shadows, and transitions.
46. Components must follow a consistent design system rather than accumulating unrelated styles.

## D. APPLICATION LAYOUT AND WINDOW BEHAVIOUR

47. The application should have a coherent, carefully designed desktop layout.
48. Navigation should be intuitive and consistent.
49. Panels should occupy intentional, fixed positions.
50. Supported panels must be resizable.
51. Supported panels must be collapsible and expandable.
52. Do not implement free drag-and-drop panel rearrangement.
53. Keep panel positioning consistent and predictable.
54. Layouts must adapt to different window sizes.
55. Window resizing must not break component alignment or content visibility.
56. Fix scrolling throughout the application.
57. Avoid accidental nested-scroll problems and inaccessible content.
58. Each region should scroll appropriately.
59. Provide useful keyboard shortcuts for common actions.
60. Make shortcuts discoverable.
61. Provide appropriate hover, active, focus, disabled, and selected states.
62. Use subtle animations and polished transitions.
63. Animations should improve the experience without slowing down the application.
64. Expanding, collapsing, navigating, switching tabs, and changing states should feel smooth.
65. Provide clear visual feedback for user interactions.

## E. DASHBOARDS AND PROJECT MANAGEMENT

66. Provide a global dashboard for an overview of all projects and activity.
67. Provide a separate dashboard or workspace for each project.
68. Support multiple independent projects.
69. Make individual projects visually distinguishable.
70. Support project tags.
71. Support pinned projects.
72. Provide clear project cards and project identity.
73. Project removal must offer a choice between keeping project files and deleting them.
74. Each project must maintain independent sessions.
75. Only one coding task may execute at a time within a project.
76. Provide project activity history.
77. Provide task history.
78. Make previous activity and task outcomes accessible.
79. Clearly communicate the current project's state and activity.
80. Project-specific conversations, instructions, tasks, and agent activity should remain associated with the correct project.

## F. GRAPH / TREE / SPIDER VISUAL OVERVIEW — HISTORICAL REQUIREMENT TO RECOVER

81. A graph/tree/spider-style visual overview is an important part of the UI vision. The user explicitly reminded me that this was previously discussed and was missing from the earlier design inventory.
82. This must not be silently replaced with an ordinary list, table, or dashboard.
83. Its exact original purpose, node types, relationships, interactions, layout, and screen placement have not yet been recovered from the available historical context.
84. Do not invent those details and claim they were previously specified.
85. Recover the original discussion before finalising this feature's specification.
86. Preserve this as a major unresolved design requirement rather than dropping it.

## G. CONVERSATIONS AND PROJECT COMMUNICATION

87. Provide a dedicated project-scoped conversation interface.
88. Conversations must autosave.
89. Allow users to rename conversations.
90. Allow users to search conversations.
91. Support conversation categories.
92. Support attachments.
93. Provide a polished attachment experience.
94. Make conversation history accessible and organised.
95. Ensure conversation interfaces remain consistent with the rest of Archify.
96. Make long conversations readable and navigable.

## H. TERMINAL EXPERIENCE

97. Provide an integrated terminal experience.
98. Support multiple terminal tabs.
99. Make terminal tabs easy to switch between.
100. Make terminal output readable.
101. Integrate terminal panels naturally into the workspace.
102. Terminal panels should respect the resizable and collapsible panel behaviour.
103. Terminal scrolling must work correctly.
104. Terminal interactions should feel native to the application.

## I. AI AGENTS AND AUTONOMOUS EXECUTION

105. Archify has two important agent roles: the Prompt Agent and the Coding Agent.
106. The Prompt Agent acts as the planning, reviewing, and corrective intelligence.
107. The Coding Agent performs actual coding work.
108. Make their roles visually understandable and distinguishable.
109. Show which agent is currently active.
110. Communicate whether an agent is planning, executing, reviewing, waiting, or finished.
111. Provide clear task lifecycle visibility.
112. Communicate the execution loop: Execute → Report → Review → Correct → Execute.
113. Provide useful live activity indicators.
114. Show meaningful progress without fabricating progress percentages.
115. Display task states such as queued, planning, executing, verifying, reviewing, retrying, completed, failed, and interrupted.
116. Make execution output and logs accessible.
117. Clearly distinguish successful completion from failed or incomplete execution.
118. Make verification results visible.
119. Make review outcomes understandable.
120. Make retry and recovery behaviour understandable.
121. Provide a monitoring experience for active and previous tasks.
122. Provide useful notifications for significant events.
123. Make agent activity understandable without overwhelming the user with technical noise.

## J. REPORTING AND MONITORING

124. Provide access to task reports.
125. Support Markdown reports.
126. Support PDF reports.
127. Present reports in a readable, polished format.
128. Make historical task reports accessible.
129. Make important execution events discoverable.
130. Keep monitoring information organised and project-aware.
131. Distinguish actual execution results from agent-generated claims.

## K. SETTINGS AND CONFIGURATION

132. Provide a dedicated settings experience.
133. Organise settings into understandable sections.
134. Provide theme controls.
135. Provide interface-density controls.
136. Provide font-size controls.
137. Provide provider-profile management.
138. Provide secure credential configuration.
139. Show detected installed coding agents.
140. Support manual agent configuration.
141. Provide model-selection controls.
142. Support configured automatic model overrides.
143. Provide token-usage tracking.
144. Do not turn token tracking into a cost dashboard.
145. Provide global and project-specific ARCHIFY.md instruction management.
146. Provide skills management.
147. Include useful help and user-control interfaces.
148. Make privacy-related settings understandable and accessible.

## L. EMPTY, LOADING, ERROR AND SUCCESS STATES

149. Empty dashboards should be intentionally designed.
150. Empty project states should guide the user appropriately.
151. Empty conversation and history states should not look unfinished.
152. Loading states should be polished and informative.
153. Error states should communicate what happened and what the user can do.
154. Success states should provide clear feedback.
155. Destructive actions should have appropriate confirmation experiences.
156. Interrupted and failed tasks must not appear successful.
157. Disabled and unavailable functionality should be visually understandable.

## M. RESPONSIVENESS, ACCESSIBILITY AND USABILITY

158. Maintain readable contrast.
159. Keep text legible across both themes.
160. Support keyboard navigation.
161. Provide visible keyboard focus.
162. Keep controls appropriately sized and accessible.
163. Ensure important information is not communicated through colour alone.
164. Maintain consistent component behaviour.
165. Make the interface usable at different desktop window sizes.
166. Avoid clipping, overlapping, and inaccessible controls.
167. Make navigation and important actions discoverable.
168. Keep information density balanced.

## N. PRIVACY AND USER CONTROL

169. Make privacy controls visible and understandable.
170. Telemetry must be opt-in.
171. Crash reporting must be opt-in.
172. Do not silently collect user information.
173. Provide clear controls over application behaviour.
174. Preserve project data and user settings.
175. Do not introduce unnecessary background services or unexplained activity.

## O. EXPLICITLY EXCLUDED FROM THE INITIAL PRODUCT SCOPE

176. No built-in code editor.
177. No dedicated file explorer.
178. No built-in Git management interface.
179. No free drag-and-drop rearrangement of panels.
180. No cost dashboard.
181. No spending-limit system.
182. No unnecessary visual widgets or decorative complexity.
183. No superficial recolouring presented as a complete redesign.
184. No replacement of working functionality merely to make the interface look different.

## P. FINAL PRODUCT QUALITY

185. The entire application must have a unified design language.
186. Every screen must be designed intentionally.
187. The dashboard, project workspace, conversations, terminal, monitoring, settings, and help screens must feel like one product.
188. Components must be visually consistent.
189. Navigation must be predictable.
190. Interactions must feel polished.
191. The interface must feel responsive and performant.
192. The application must communicate its purpose immediately.
193. Archify must look like a premium AI development environment.
194. A colour change, logo replacement, or superficial CSS update does not qualify as a redesign.
195. The final result must be recognisably Archify, with its own personality and identity.

---
