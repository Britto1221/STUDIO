# Studio — Mobile Interaction Report

## Verified Mobile Interactions (`390×844`, `430×932`, `710×1536`)
- Hamburger button opens `clamp(260px, 66vw, 468px)` drawer (`aria-hidden="false"`).
- Selecting any destination (`Chat`, `Search`, `Projects`, `Artifacts`, `Creations`, `References`, `Settings`) closes drawer (`aria-hidden="true"`, `pointerEvents: 'none'`).
- Creating, opening, renaming, and deleting projects work cleanly on mobile with zero horizontal overflow.
- Opening chat artifact cards launches the 6-view architectural viewer (`3D`, `Front`, `Side`, `Plan`, `Section`, `Rooms`, `Details`) with touch-friendly controls.
