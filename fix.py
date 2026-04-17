import os

file_path = "web/src/app/_components/TransitMap.tsx"
with open(file_path, "r") as f:
    code = f.read()

# The file is currently:
# [TOP STUFF]
# {/* Settings menu - Top Left Corner */}
# ...
#         {showSettingsMenu && ( ... )}
#       </div>  (from original extraction)
#     </div>    (from original extraction)
# 
#     {/* Import confirmation modal */}
# [MODALS]
#   </div>
# );
# }
#       </div>  (stray)
#     </div>    (stray)
#     {/* Lines legend + neighbourhood panel — top left */}
# [ORPHANED PANELS]
# EOF

# 1. We must slice the file into 3 parts:
# A: From start to `    {/* Import confirmation modal */}` (Exclusive)
# B: From `    {/* Import confirmation modal */}` to `}\n      </div>\n    </div>\n` (Exclusive of the stray divs, but inclusive of `}`)
# C: From `    {/* Lines legend + neighbourhood panel — top left */}` to EOF

modals_start_marker = "    {/* Import confirmation modal */}"
lines_start_marker = "    {/* Lines legend + neighbourhood panel — top left */}"

modals_start_idx = code.find(modals_start_marker)
lines_start_idx = code.find(lines_start_marker)

if modals_start_idx != -1 and lines_start_idx != -1:
    part_a = code[:modals_start_idx]
    
    # We find where the stray divs are by locating the `}\n      </div>\n    </div>\n` right before lines_start_marker
    stray_divs_start = code.rfind("      </div>\n    </div>\n", modals_start_idx, lines_start_idx)
    
    if stray_divs_start != -1:
        part_b = code[modals_start_idx:stray_divs_start] # This includes `);\n}\n`
    else:
        part_b = code[modals_start_idx:lines_start_idx]
        
    part_c = code[lines_start_idx:]
    
    # Now Part C (Orphaned panels) needs to be inserted right after Part A and right before Part B!
    # And Part B ends with `);\n}`, so placing Part C before it puts Part C INSIDE the TransitMap component!
    
    # Wait, the end of Part B is:
    #   </div>
    # );
    # }
    # Let's cleanly separate the closing tags from the modals.
    closing_tags = "  </div>\n);\n}"
    closing_tags_idx = part_b.rfind(closing_tags)
    
    if closing_tags_idx != -1:
        modals_only = part_b[:closing_tags_idx]
        
        # Correctly assembled file:
        # Part A (Settings) + Part C (Lines + Dock) + Modals Only + Closing tags
        reassembled = part_a + part_c + "\n" + modals_only + closing_tags + "\n"
        
        with open(file_path, "w") as f:
            f.write(reassembled)
        
        print("Success! File reassembled.")
    else:
        print("Error: Could not find closing tags ")
else:
    print("Error: Could not find markers")
