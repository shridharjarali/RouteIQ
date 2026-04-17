import os

file_path = "web/src/app/_components/TransitMap.tsx"
with open(file_path, "r") as f:
    code = f.read()

# 1. Add `isLinesExpanded` state
state_anchor = "  const [selectedRoute, setSelectedRoute] = useState<Route | null>(null);"
state_addition = "  const [isLinesExpanded, setIsLinesExpanded] = useState<boolean>(true);\n"
if "isLinesExpanded" not in code:
    code = code.replace(state_anchor, state_addition + state_anchor)


# 2. Modify Lines panel header
old_lines_header = """    <div className="absolute top-8 left-8 flex flex-col pointer-events-auto shadow-2xl" style={{ maxHeight: "calc(100vh - 64px)" }}>
      <div className="rounded-[24px] glass-panel w-72 flex flex-col overflow-hidden shrink-0" style={experimentalFeatures ? { height: linesHeight } : { maxHeight: "calc(100vh - 96px)" }}>
        {/* sticky header */}
        <div className="px-4 pt-4 pb-2 shrink-0">
          <div className="flex items-center justify-between">
            <p className="text-lg font-bold text-stone-800 dark:text-stone-100">Lines</p>
            {selectedStop && selectedRoute && (
              <span className="flex items-center gap-1.5 rounded-full bg-stone-100 dark:bg-stone-800 px-2 py-0.5 text-[10px] font-semibold text-stone-600 dark:text-stone-300 animate-pulse">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: selectedRoute.color }} />
                selected
              </span>
            )}
          </div>
          {selectedStop && selectedRoute && (
            <p className="mt-1 text-xs font-medium truncate" style={{ color: selectedRoute.color }}>
              📍 {selectedStop}
            </p>
          )}
        </div>
        {/* scrollable content */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4">"""

new_lines_header = """    <div className="absolute top-24 left-6 flex w-72 flex-col gap-2 pointer-events-auto shadow-2xl z-40">
      <div className="rounded-[24px] glass-panel flex flex-col overflow-hidden shrink-0 transition-all" style={experimentalFeatures ? { height: isLinesExpanded ? linesHeight : '3.5rem' } : { maxHeight: isLinesExpanded ? "calc(100vh - 220px)" : '3.5rem' }}>
        {/* sticky header */}
        <button onClick={() => setIsLinesExpanded(!isLinesExpanded)} className="px-5 py-[0.875rem] shrink-0 flex items-center justify-between hover:bg-stone-50/50 transition-colors w-full text-left">
          <div className="flex items-center gap-2">
            <p className="text-lg font-bold text-stone-800 dark:text-stone-100">Lines</p>
            {selectedStop && selectedRoute && (
              <span className="flex items-center gap-1.5 rounded-full bg-stone-100 dark:bg-stone-800 px-2 py-0.5 text-[10px] font-semibold text-stone-600 dark:text-stone-300 animate-pulse">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: selectedRoute.color }} />
              </span>
            )}
          </div>
          <svg viewBox="0 0 10 10" fill="currentColor" className={`h-3 w-3 text-stone-400 transition-transform ${isLinesExpanded ? "rotate-0" : "-rotate-90"}`}><path d="M2 3l3 4 3-4H2z" /></svg>
        </button>
        {/* scrollable content */}
        {isLinesExpanded && (
        <div className="flex-1 min-h-0 overflow-y-auto px-4 pb-4 border-t border-stone-200/50">"""

code = code.replace(old_lines_header, new_lines_header)

# Note: We need to close the `isLinesExpanded` wrapper after the Lines panel.
# We will do this by finding the `</div>` that closes the lines panel and injecting Import/Export below it inside the outer left-sidebar flex container.
# Currently the lines panel ends with:
#               <path ... />
#             </svg>
#             <span>New Line</span>
#           </button>
#         )}
#       </div>
#     </div>

# The second `</div>` is the closing of `w-72 flex...`.
old_lines_footer = """          </button>
        )}
      </div>
    </div>"""

new_lines_footer = """          </button>
        )}
      </div>
      )}
      </div>

      {/* Embedded Import / Export Buttons within the Left Nav-Bar */}
      <button onClick={handleImport} className="flex h-[3.5rem] items-center gap-3 rounded-[1.5rem] glass-panel px-5 text-base font-medium text-stone-700 shadow-lg hover:bg-stone-50/50 transition-colors w-full">
        <svg viewBox="0 0 16 16" fill="none" className="h-4 w-4 shrink-0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 2v8M5 7l3 3 3-3" /><rect x="2" y="11" width="12" height="3" rx="1" fill="none" />
        </svg>
        Import
      </button>
      <button onClick={handleExport} disabled={exportProgress !== null} className="flex h-[3.5rem] items-center gap-3 rounded-[1.5rem] glass-panel px-5 text-base font-medium text-stone-700 shadow-lg hover:bg-stone-50/50 transition-colors w-full disabled:opacity-60 disabled:cursor-not-allowed relative">
        <svg viewBox="0 0 16 16" fill="none" className="h-4 w-4 shrink-0" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M8 10V2M5 5l3-3 3 3" /><rect x="2" y="11" width="12" height="3" rx="1" fill="none" />
        </svg>
        Export
        {hasUnsaved && <span className="absolute right-4 h-2 w-2 rounded-full bg-amber-400" title="Unsaved changes" />}
      </button>
    </div>"""

code = code.replace(old_lines_footer, new_lines_footer)


# 3. Move Top-Right Controls to Bottom Center
old_right_dock_header = """    {/* Right-side vertical toolbar */}
    <div className="pointer-events-none absolute top-24 right-6 flex flex-col items-end gap-3 z-40">"""

new_bottom_dock_header = """    {/* Bottom-Center tool dock */}
    <div className="pointer-events-none absolute bottom-6 left-1/2 -translate-x-1/2 flex flex-row items-end gap-3 z-40">"""

code = code.replace(old_right_dock_header, new_bottom_dock_header)


# 4. Turn Tooltips inside the dock to be Top-Oriented instead of Right-Oriented
code = code.replace(
    'className="pointer-events-none absolute right-full mr-3 rounded-md bg-stone-800 px-2 py-1 text-xs whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100"',
    'className="pointer-events-none absolute bottom-full mb-3 left-1/2 -translate-x-1/2 rounded-md bg-stone-800 px-2 py-1 text-xs whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100"'
)
code = code.replace(
    'className="pointer-events-none absolute right-full mr-3 top-1/2 -translate-y-1/2 rounded-md bg-stone-800 px-2 py-1 text-xs whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100"',
    'className="pointer-events-none absolute bottom-full left-1/2 mb-3 -translate-x-1/2 rounded-md bg-stone-800 px-2 py-1 text-xs whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100"'
)
code = code.replace(
    'className="absolute top-1/2 right-[calc(-100%+4px)] -translate-y-1/2 border-4 border-transparent border-l-stone-800"',
    'className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-stone-800"'
)


# 5. Extract Settings and place it at Top Left (absolute top-6 left-6 pointer-events-auto)
# The settings menu section starts below the original "Import/Export" dropdown logic.
import_export_settings_start = code.find('{/* Import / Export / Settings — top right under draw tools */}')
if import_export_settings_start != -1:
    import_export_settings_end = code.find('    {/* Active context panel (Right Side) */}', import_export_settings_start)
    
    settings_code = """
    {/* Settings menu - Top Left Corner */}
    <div className="pointer-events-none absolute top-6 left-6 z-50">
      <div ref={settingsMenuRef} className="pointer-events-auto group relative flex items-center justify-start">
        <button
          onClick={() => setShowSettingsMenu((v) => !v)}
          className={`flex h-14 w-14 items-center justify-center rounded-[1.25rem] glass-panel shadow-lg transition-all ${showSettingsMenu ? "text-stone-900 bg-white" : "text-stone-600 hover:text-stone-900 border border-stone-200/50"}`}
          aria-label="Settings"
        >
          <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
        <div className="pointer-events-none absolute right-full mr-3 z-50 rounded-md bg-stone-800 px-2 py-1 text-xs whitespace-nowrap text-white opacity-0 transition-opacity group-hover:opacity-100 hidden">
          Settings
        </div>

        {showSettingsMenu && (
          {/* Settings Menu Modal Content */}
"""
    # Simply replace the old Import/Export/Settings block entirely with the Settings Menu positioned Top Left
    # Wait, the settings menu has very complex content (Auth, Data source, checkboxes, etc...)
    # We must preserve the inside of the settings menu!
    
    # Let's extract everything inside `{showSettingsMenu && (` up to the end of the block.
    # The block ends right before `{/* Active context panel (Right Side) */}`
    settings_dropdown_start = code.find('{showSettingsMenu && (', import_export_settings_start)
    if settings_dropdown_start != -1:
        extracted_settings_dropdown = code[settings_dropdown_start:import_export_settings_end]
        
        # Now replace the entire old Import/Export/Settings block
        # Instead of replacing, we will slice it out
        # And inject our new Settings block (with the extracted dropdown content) at the Top-Left corner!
        
        # Construct the new Settings block
        settings_top_left = f"""
    {{/* Settings menu - Top Left Corner */}}
    <div className="pointer-events-none absolute top-6 left-6 z-50">
      <div ref={{settingsMenuRef}} className="pointer-events-auto group relative flex items-center justify-start">
        <button
          onClick={{() => setShowSettingsMenu((v) => !v)}}
          className={{`flex h-[3.5rem] w-[3.5rem] items-center justify-center rounded-[1.75rem] glass-panel shadow-lg transition-all ${{showSettingsMenu ? "text-stone-900 bg-white" : "text-stone-600 hover:text-stone-900 hover:bg-stone-50/50"}}`}}
          aria-label="Settings"
        >
          <svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
        {extracted_settings_dropdown}
      </div>
    </div>
"""
        code = code[:import_export_settings_start] + code[import_export_settings_end:]
        
        # Inject settings_top_left somewhere near the beginning of the UI render block
        ui_start = code.find('{/* Context menus / Contextless modest alerts */}')
        if ui_start != -1:
            code = code[:ui_start] + settings_top_left + code[ui_start:]
        else:
            code = code.replace('{/* Lines legend + neighbourhood panel — top left */}', settings_top_left + '    {/* Lines legend + neighbourhood panel — top left */}')

# 6. Change dropdown anchor from absolute right-0 to absolute left-0 for settings menu (since it's now open from left)
code = code.replace(
    'className="max-h-[calc(75vh-5rem)] overflow-y-auto absolute right-0 top-full mt-2 w-64 rounded-[24px] glass-panel z-30"',
    'className="max-h-[calc(75vh-5rem)] overflow-y-auto absolute left-0 top-[calc(100%+0.5rem)] mt-0 w-72 rounded-[24px] glass-panel z-50"'
)

# 7. Make draw-toolbar flex horizontal!
code = code.replace(
    'className="flex flex-col items-center gap-1 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 py-2 px-1 shadow-md"',
    'className="flex flex-row items-center gap-1 rounded-2xl bg-white dark:bg-stone-900 border border-stone-200 py-1 px-2 shadow-md"'
)

with open(file_path, "w") as f:
    f.write(code)

print("Python Refactor complete!")
