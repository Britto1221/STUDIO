# Offline vocabulary-to-geometry execution benchmark

This deterministic benchmark exercises 26 representative architectural terms and one additional unseen combination through Studio's local knowledge lookup, construction compiler and reference-scene builder. It makes no model-provider calls and incurs no API cost.

For each query, the test verifies that retrieval contains the expected concept, compiles an authored canonical construction plan, checks a term-specific geometry property, then confirms that the compiled model produces a non-empty render scene. The Japanese timber case retrieves the source-linked `japanese` style profile while compiling a layered timber façade assembly.

The composition case combines a high-tech typology with diagrid and exoskeleton panels on opposing elevations and a space-frame roof. It places the existing generic concept builders into one plan; it does not add a per-building generator.

The tested terms are: Brutalist cantilever, parametric façade, diagrid, double-skin façade, terracotta jaali, tropical overhang, folded plate roof, organic shell, Gothic ribbed vault, flying buttress, Mughal pishtaq, chhatri, Ottoman dome assembly, classical colonnade, Japanese layered timber façade, Art Deco stepped massing, space frame, courtyard, pilotis, green roof, verandah, entrance canopy, clerestory, ribbon window, curved curtain wall, and exoskeleton. The entrance canopy case checks alignment with the compiled door, attachment at the host-wall plane, post clearance and fit within the forecourt.

The executable evidence is [`vocabulary-execution.test.ts`](../../../tests/unit/architecture/vocabulary-execution.test.ts). The generated [`knowledge execution register`](knowledge-execution-register.json) inventories declared knowledge-to-geometry paths.

## Result

At the previous integration checkpoint, focused suites passed the original 25 direct-term cases, the unseen composition case, the knowledge and knowledge-evaluation suites, TypeScript checking, ESLint on changed TypeScript files and the whitespace diff check. The current vocabulary run passes all 26 direct-term cases and the composition case (27 tests).

## Limits

This proves concept retrieval and geometry execution for these authored plans. It does not test independent text-to-plan generation, establish that an LLM will choose the right design, rate professional visual quality, certify structural or accessibility performance, or prove broad architectural coverage. The twelve-scene exterior review is a separate authored-plan rendering and drawing checkpoint; its remaining quality gaps are documented in the [review](README.md).
