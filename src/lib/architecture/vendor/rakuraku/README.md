# rakuraku-IFC member sources

The files `members/handrail.js`, `geometry.js`, `contours.js` and `preview-shapes.js` are copied from [rakuraku-IFC](https://github.com/Kurikara-dev/rakuraku-IFC) revision `7493d2462925fe24e23f1ba03bedfdb579ab6810`. The source is MIT licensed; its licence text is preserved in `LICENSE.txt`. The declaration file `members/handrail.d.ts` is Studio-authored and describes only the source function used here. The source's vendor three.js bundle, reference mesh and IFC writer are not included.

`rakuraku-handrail.ts` validates metre-based inputs, executes the original `generateHandrail` function, and converts its solid profiles into Studio's bounded canonical mesh forms. Each rail, post and toeboard receives a stable selectable assembly ID. Parameter changes regenerate the source assembly; the individual mesh forms support scoped selection and removal but do not expose source-specific dimension handles in the existing editor.

`members/window.js` comes from the same pinned revision. Its declaration file is Studio-authored. Studio executes `generateWindow` and uses the shared solid adapter to preserve jambs, sashes and glazing. Placement assumes an existing wall opening.

`members/foldedroof.js` and `members/folded-profile.js` also come from that revision. Studio executes the original generator for panels of up to three ribs, within the existing solid profile budget. The declaration is Studio-authored.

`members/parapet.js` comes from the same revision. Its wall upstand and aluminium coping stay independently selectable. The declaration is Studio-authored.
