import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import sharp, { type OverlayOptions } from "sharp";
import type { AiArchitecturalSpec } from "@/lib/3d-engine/ai-architect";
import { IFA_SIX_CATEGORIES } from "./brief-analyzer";
import {
  renderAnnotatedFloorPlanSvg,
  renderEnvironmentalAndExplodedSvg,
  renderMassingEvolutionSvg,
  renderSectionAndRoofPlanSvg,
  renderSiteAndContextDiagramSvg,
  renderWallSectionAndSequenceSvg,
} from "./architectural-diagrams";
import type {
  BoardVisualQualityReport,
  CategoryEvaluation,
  CompactSpaceProgramEvaluation,
  CompetitionScorecard,
  DesignConcept,
  EnvironmentalEvaluation,
  PresentationBoardInput,
  RenderedPresentationBoard,
  SiteAnalysisResult,
  StructuralFeasibilityReport,
  SubmissionValidationReport,
} from "./types";

function clampScore(n: number): number {
  return Math.round(Math.max(1, Math.min(10, n)) * 10) / 10;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const w of words) {
    if ((current + " " + w).trim().length > maxChars) {
      if (current) lines.push(current.trim());
      current = w;
    } else {
      current = (current + " " + w).trim();
    }
  }
  if (current) lines.push(current.trim());
  return lines;
}

export function evaluateCompetitionEntry(params: {
  competitionName?: string;
  concept: DesignConcept;
  spec: AiArchitecturalSpec;
  site: SiteAnalysisResult;
  spacePlan: CompactSpaceProgramEvaluation;
  environmental: EnvironmentalEvaluation;
  structural: StructuralFeasibilityReport;
  boardsCount?: number;
}): CompetitionScorecard {
  const {
    competitionName = "IFA Compact Living 2027",
    concept,
    spec,
    site,
    spacePlan,
    environmental,
    structural,
    boardsCount = 4,
  } = params;

  const categories: CategoryEvaluation[] = IFA_SIX_CATEGORIES.map((cat) => {
    switch (cat.id) {
      case "environmental_stewardship": {
        const avgEnv =
          (environmental.daylightAndShadingScore +
            environmental.crossVentilationScore) /
          2;
        const score = clampScore(avgEnv);
        return {
          categoryId: cat.id,
          code: cat.code,
          title: cat.title,
          score,
          evidence: [
            `Rule-based daylight: ${environmental.daylightAndShadingScore}/10; cross-ventilation: ${environmental.crossVentilationScore}/10`,
            `${environmental.materialsCompared.length} low-carbon assemblies compared`,
          ],
          strengths: [
            "Reversible CLT & wood-fiber assembly with passive overhang + stack ventilation",
          ],
          weaknesses: environmental.climateAssumed
            ? ["Climate zone assumed (site climate not supplied)"]
            : [],
          missingResponses: environmental.climateAssumed
            ? ["Verified local climate data"]
            : [],
          recommendations: environmental.recommendations,
        };
      }
      case "urban_fabric": {
        const hasContext = !site.needsHypotheticalConfirmation;
        const score = clampScore(hasContext ? 8.8 : 7.4);
        return {
          categoryId: cat.id,
          code: cat.code,
          title: cat.title,
          score,
          evidence: [
            `Context: ${site.contextType}`,
            `Urban response: ${concept.surroundingsRelationship}`,
          ],
          strengths: [
            "Compact 7.0×4.0 m footprint respects daylight setbacks and alley delivery",
          ],
          weaknesses:
            site.missingData.length > 0
              ? [`Missing site inputs: ${site.missingData.slice(0, 2).join("; ")}`]
              : [],
          missingResponses: site.missingData,
          recommendations: site.needsHypotheticalConfirmation
            ? ["Confirm exact plot width, depth, and neighboring setback constraints"]
            : ["Verify local municipal infill setback and fire-separation rules"],
        };
      }
      case "realism_representation": {
        const areaAccurate = Math.abs(spacePlan.areaDeltaSqM) <= 0.5;
        const score = clampScore(areaAccurate ? 9.0 : 7.5);
        return {
          categoryId: cat.id,
          code: cat.code,
          title: cat.title,
          score,
          evidence: [
            `Gross: ${spacePlan.grossFloorAreaSqM} m² vs ${spacePlan.targetAreaSqM} m² target`,
            `${spec.openings.length} coordinated openings, ${spec.rooms.length} defined zones`,
          ],
          strengths: [
            "Coordinated 3D model, 1:50 plan, section A-A', roof plan & 1:10 wall section",
          ],
          weaknesses: spacePlan.clearancesAndConflicts,
          missingResponses: structural.requiresLicensedEngineerReview,
          recommendations:
            spacePlan.clearancesAndConflicts.length > 0
              ? ["Resolve flagged clearance/area conflicts before final board export"]
              : ["Verify municipal code egress prior to construction"],
        };
      }
      case "programmatic_innovation": {
        const lowCirc = spacePlan.circulationRatio <= 0.16;
        const score = clampScore(lowCirc ? 9.1 : 8.0);
        return {
          categoryId: cat.id,
          code: cat.code,
          title: cat.title,
          score,
          evidence: [
            `Circulation ratio: ${(spacePlan.circulationRatio * 100).toFixed(0)}%`,
            `Innovation: ${concept.mainInnovation}`,
          ],
          strengths: [
            "Multi-functional utility spine + fold-down sleep alcove maximize 28 m²",
          ],
          weaknesses: concept.potentialWeaknesses,
          missingResponses: [],
          recommendations: [
            "Show day/night transformable states clearly in plan",
          ],
        };
      }
      case "speculative_building_science": {
        const score = clampScore(8.4);
        return {
          categoryId: cat.id,
          code: cat.code,
          title: cat.title,
          score,
          evidence: [
            `1.2 m modular CLT + reversible helical screw-piles`,
            `200 mm vapor-open wood-fiber envelope`,
          ],
          strengths: [
            "Zero-concrete foundation and dry-bolted cassettes enable full disassembly",
          ],
          weaknesses: structural.flaggedIssues,
          missingResponses: [
            "Joint-level hygrothermal & lateral shear engineering sign-off",
          ],
          recommendations: [
            "Obtain licensed structural engineer sign-off for lateral bracing",
          ],
        };
      }
      case "novel_visualization": {
        const hasAllBoards = boardsCount === 4;
        const score = clampScore(hasAllBoards ? 9.0 : 7.2);
        return {
          categoryId: cat.id,
          code: cat.code,
          title: cat.title,
          score,
          evidence: [
            `${boardsCount}/4 non-redundant JPEG boards (2400×1700 px, <=10 MB)`,
            "7 rendered 3D/orthographic views + coordinated vector drawings & details",
          ],
          strengths: [
            "Editorial grid with unique architectural story and drawing set per board",
          ],
          weaknesses: hasAllBoards ? [] : ["Fewer than 4 boards prepared"],
          missingResponses: [],
          recommendations: [
            "Verify print legibility at A1/A2 scale before final upload",
          ],
        };
      }
    }
  });

  const overallReadinessScore = clampScore(
    categories.reduce((sum, c) => sum + c.score, 0) / categories.length,
  );

  return {
    competitionName,
    overallReadinessScore,
    categories,
    summary: `Overall IFA competition readiness: ${overallReadinessScore}/10 across all 6 evaluation categories (A–F).`,
  };
}

function buildTextBlockSvg(
  x: number,
  y: number,
  width: number,
  height: number,
  sections: Array<{ heading: string; body: string }>,
  accent: string,
): string {
  let cursorY = y + 26;
  const maxChars = Math.max(24, Math.floor((width - 36) / 8.8));
  const parts: string[] = [
    `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#FFFFFF" stroke="#D6D1C7" stroke-width="1.5"/>`,
  ];

  for (const sec of sections) {
    if (cursorY > y + height - 30) break;
    parts.push(
      `<text x="${x + 18}" y="${cursorY}" font-family="Georgia, serif" font-size="16" font-weight="700" fill="${accent}">${escapeXml(sec.heading)}</text>`,
    );
    cursorY += 22;
    const lines = wrapText(sec.body, maxChars);
    for (const line of lines) {
      if (cursorY > y + height - 14) break;
      parts.push(
        `<text x="${x + 18}" y="${cursorY}" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#252724">${escapeXml(line)}</text>`,
      );
      cursorY += 19;
    }
    cursorY += 14;
  }

  return parts.join("\n  ");
}

function buildScorecardPanelSvg(
  scorecard: CompetitionScorecard,
  x: number,
  y: number,
  width: number,
  height: number,
  accent: string,
): string {
  const rowH = Math.floor((height - 110) / scorecard.categories.length);
  const rows = scorecard.categories
    .map((c, idx) => {
      const ry = y + 72 + idx * rowH;
      const evidence = c.evidence[0] ?? "";
      const strength = c.strengths[0] ?? "";
      const weakness = c.weaknesses[0] ?? c.missingResponses[0] ?? "None flagged";
      return `<g>
        <line x1="${x + 16}" y1="${ry}" x2="${x + width - 16}" y2="${ry}" stroke="#E6E2D9" stroke-width="1"/>
        <text x="${x + 16}" y="${ry + 18}" font-family="Georgia, serif" font-size="13" font-weight="700" fill="${accent}">${c.code} · ${escapeXml(c.title)}</text>
        <text x="${x + width - 16}" y="${ry + 18}" text-anchor="end" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="${accent}">${c.score.toFixed(1)}/10</text>
        <text x="${x + 16}" y="${ry + 35}" font-family="Arial, sans-serif" font-size="11" fill="#252724">Evidence: ${escapeXml(evidence.slice(0, 74))}</text>
        <text x="${x + 16}" y="${ry + 50}" font-family="Arial, sans-serif" font-size="11" fill="#2E5741">+ ${escapeXml(strength.slice(0, 78))}</text>
        <text x="${x + 16}" y="${ry + 65}" font-family="Arial, sans-serif" font-size="11" fill="#8C5319">Δ ${escapeXml(weakness.slice(0, 78))}</text>
      </g>`;
    })
    .join("\n");

  return `<g>
    <rect x="${x}" y="${y}" width="${width}" height="${height}" fill="#FFFFFF" stroke="#D6D1C7" stroke-width="1.5"/>
    <text x="${x + 16}" y="${y + 28}" font-family="Georgia, serif" font-size="17" font-weight="700" fill="${accent}">IFA EVALUATION SCORECARD &amp; DISCLOSURE</text>
    <text x="${x + width - 16}" y="${y + 28}" text-anchor="end" font-family="Arial, sans-serif" font-size="14" font-weight="700" fill="${accent}">COMPOSITE: ${scorecard.overallReadinessScore.toFixed(1)}/10</text>
    <text x="${x + 16}" y="${y + 48}" font-family="Arial, sans-serif" font-size="11" fill="#686C65">Per-category assessment (A–F) with evidence, strengths, and gaps · AI tools disclosed in metadata</text>
    ${rows}
  </g>`;
}

export async function composePresentationBoards(
  boards: PresentationBoardInput[],
): Promise<RenderedPresentationBoard[]> {
  if (boards.length === 0 || boards.length > 4) {
    throw new Error(
      `IFA competition allows 1 to 4 presentation boards; received ${boards.length}.`,
    );
  }

  const results: RenderedPresentationBoard[] = [];

  for (const board of boards) {
    const widthPx =
      board.widthPx ?? (board.orientation === "landscape" ? 2400 : 1700);
    const heightPx =
      board.heightPx ?? (board.orientation === "landscape" ? 1700 : 2400);
    const accent = board.accentHex ?? "#263D32";
    const headerHeight = 104;
    const margin = 44;

    const composites: OverlayOptions[] = [];
    const panelLabels: string[] = [];
    const sourceViewNames: string[] = [];
    const panelFramesSvg: string[] = [];

    if (board.panels && board.panels.length > 0) {
      for (const p of board.panels) {
        panelLabels.push(p.label);
        if (p.sourceViewName) sourceViewNames.push(p.sourceViewName);

        panelFramesSvg.push(
          `<rect x="${p.x}" y="${p.y}" width="${p.width}" height="${p.height}" fill="#FFFFFF" stroke="#D6D1C7" stroke-width="1.5"/>`,
        );

        const captionH = p.caption ? 34 : 0;
        const innerH = p.height - captionH - 8;
        const innerW = p.width - 8;

        if (p.png) {
          const resized = await sharp(p.png)
            .resize(innerW, innerH, {
              fit: "cover",
              position: "centre",
            })
            .png()
            .toBuffer();
          composites.push({ input: resized, left: p.x + 4, top: p.y + 4 });
        } else if (p.svg) {
          const rasterized = await sharp(Buffer.from(p.svg))
            .resize(innerW, innerH, {
              fit: "contain",
              background: { r: 255, g: 255, b: 255, alpha: 1 },
            })
            .png()
            .toBuffer();
          composites.push({ input: rasterized, left: p.x + 4, top: p.y + 4 });
        }

        if (p.caption) {
          panelFramesSvg.push(
            `<rect x="${p.x}" y="${p.y + p.height - captionH}" width="${p.width}" height="${captionH}" fill="#F3F0E8"/>`,
            `<text x="${p.x + 14}" y="${p.y + p.height - 12}" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#263D32">${escapeXml(p.caption)}</text>`,
          );
        }
      }
    }

    const extraTextSvg =
      board.sections.length > 0 && (!board.panels || board.panels.length === 0)
        ? buildTextBlockSvg(
            margin,
            headerHeight + 24,
            widthPx - margin * 2,
            heightPx - headerHeight - 80,
            board.sections,
            accent,
          )
        : board.sections.length > 0
          ? board.sections
              .map((sec) => {
                // Embedded inside designated bottom-right text slot if provided via boardNumber layout
                return `<!-- ${escapeXml(sec.heading)} -->`;
              })
              .join("\n")
          : "";

    // If panels exist and sections exist, place sections cleanly in bottom-right slot if board 1/3
    let editorialTextSlot = "";
    if (board.panels && board.panels.length > 0 && board.sections.length > 0) {
      if (board.boardNumber === 1) {
        editorialTextSlot = buildTextBlockSvg(
          1360,
          1040,
          996,
          576,
          board.sections,
          accent,
        );
      } else if (board.boardNumber === 3) {
        editorialTextSlot = buildTextBlockSvg(
          1450,
          680,
          906,
          936,
          board.sections,
          accent,
        );
      }
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="0 0 ${widthPx} ${heightPx}">
  <rect width="100%" height="100%" fill="#F8F6F0"/>
  <rect x="0" y="0" width="${widthPx}" height="${headerHeight}" fill="${accent}"/>
  <text x="${margin}" y="40" font-family="Arial, Helvetica, sans-serif" font-size="14" letter-spacing="3" fill="#D8E2DC">IFA COMPACT LIVING 2027 · BOARD 0${board.boardNumber} OF 04</text>
  <text x="${margin}" y="82" font-family="Georgia, serif" font-size="34" font-weight="700" fill="#FFFFFF">${escapeXml(board.title)}</text>
  <text x="${widthPx - margin}" y="82" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="16" fill="#E6E2D9">${escapeXml(board.subtitle)}</text>
  ${panelFramesSvg.join("\n  ")}
  ${editorialTextSlot || extraTextSvg}
  <line x1="${margin}" y1="${heightPx - 48}" x2="${widthPx - margin}" y2="${heightPx - 48}" stroke="#D6D1C7" stroke-width="1"/>
  <text x="${margin}" y="${heightPx - 22}" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#686C65">ANONYMOUS COMPETITION ENTRY · ALL MEASUREMENTS IN METERS · AI TOOLS DISCLOSED IN SUBMISSION METADATA</text>
  <text x="${widthPx - margin}" y="${heightPx - 22}" text-anchor="end" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#686C65">ENGLISH · STATIC IMAGERY · JPEG &lt;= 10 MB</text>
</svg>`;

    let pipeline = sharp(Buffer.from(svg));
    if (composites.length > 0) {
      pipeline = pipeline.composite(composites);
    }

    const jpeg = await pipeline.jpeg({ quality: 90, mozjpeg: true }).toBuffer();
    const sha256 = crypto.createHash("sha256").update(jpeg).digest("hex");

    results.push({
      boardNumber: board.boardNumber,
      title: board.title,
      format: "jpeg",
      widthPx,
      heightPx,
      jpeg,
      byteLength: jpeg.length,
      sha256,
      svgSource: svg,
      panelLabels,
      sourceViewNames,
    });
  }

  return results;
}

/**
 * High-level content-aware 4-board competition generator using distinct 3D views + vector architectural drawings.
 */
export async function composeCompetitionBoardsFromEntry(params: {
  concept: DesignConcept;
  spec: AiArchitecturalSpec;
  site: SiteAnalysisResult;
  spacePlan: CompactSpaceProgramEvaluation;
  environmental: EnvironmentalEvaluation;
  structural: StructuralFeasibilityReport;
  scorecard: CompetitionScorecard;
  viewMap: Map<string, Buffer>;
}): Promise<RenderedPresentationBoard[]> {
  const {
    concept,
    spec,
    site,
    spacePlan,
    environmental,
    structural,
    scorecard,
    viewMap,
  } = params;

  const siteSvg = renderSiteAndContextDiagramSvg(spec, site, 996, 540);
  const massingSvg = renderMassingEvolutionSvg(spec, 996, 310);
  const floorPlanSvg = renderAnnotatedFloorPlanSvg(spec, spacePlan, 1460, 860);
  const sectionRoofSvg = renderSectionAndRoofPlanSvg(spec, 1460, 610);
  const envExplodedSvg = renderEnvironmentalAndExplodedSvg(
    spec,
    environmental,
    structural,
    1380,
    1490,
  );
  const wallDetailSvg = renderWallSectionAndSequenceSvg(spec, 1380, 1490);
  const scorecardSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="906" height="820" viewBox="0 0 906 820">${buildScorecardPanelSvg(scorecard, 0, 0, 906, 820, "#263D32")}</svg>`;

  const boards: PresentationBoardInput[] = [
    {
      boardNumber: 1,
      title: "01 · Concept, Site & Urban Infill",
      subtitle: `${concept.title.replace(/^\d+\s*·\s*/, "")} · 28.0 m² Compact Residence`,
      orientation: "landscape",
      widthPx: 2400,
      heightPx: 1700,
      sections: [
        { heading: "Central Design Idea", body: concept.centralIdea },
        {
          heading: "Urban Fabric & Threshold Strategy",
          body: `${concept.surroundingsRelationship} Stepped 9.0 m² front timber deck bridges street life and private courtyard entry.`,
        },
        {
          heading: "Landscape & Site Context",
          body: `${site.microclimateNotes.join(" ")} Missing verified inputs flagged: ${site.missingData.slice(0, 3).join(", ")}.`,
        },
      ],
      panels: [
        {
          id: "b1-persp",
          label: "Dominant Exterior 3D Perspective",
          kind: "render",
          sourceViewName: "3d-perspective",
          png: viewMap.get("3d-perspective"),
          x: 44,
          y: 128,
          width: 1290,
          height: 920,
          caption: "01.1 · EXTERIOR PERSPECTIVE — SHED ROOF, CLERESTORY & 9 m² TIMBER DECK",
        },
        {
          id: "b1-front",
          label: "Front Elevation",
          kind: "render",
          sourceViewName: "front-elevation",
          png: viewMap.get("front-elevation"),
          x: 44,
          y: 1068,
          width: 1290,
          height: 548,
          caption: "01.2 · SOUTH STREET ELEVATION — LOUVER SCREEN & ENTRY CANOPY (SCALE 1:50)",
        },
        {
          id: "b1-site",
          label: "Site Plan & Context Diagram",
          kind: "diagram",
          svg: siteSvg,
          x: 1360,
          y: 128,
          width: 996,
          height: 560,
        },
        {
          id: "b1-massing",
          label: "Massing Evolution",
          kind: "diagram",
          svg: massingSvg,
          x: 1360,
          y: 708,
          width: 996,
          height: 312,
        },
      ],
    },
    {
      boardNumber: 2,
      title: "02 · Compact Space Planning & Drawings",
      subtitle: "Scale-Coordinated Plan, Section A–A', Roof Plan & Area Statement",
      orientation: "landscape",
      widthPx: 2400,
      heightPx: 1700,
      sections: [],
      panels: [
        {
          id: "b2-plan-svg",
          label: "Annotated Ground Floor Plan & Area Statement",
          kind: "drawing",
          svg: floorPlanSvg,
          x: 44,
          y: 128,
          width: 1460,
          height: 860,
        },
        {
          id: "b2-sec-roof-svg",
          label: "Annotated Section A-A' & Roof Plan",
          kind: "drawing",
          svg: sectionRoofSvg,
          x: 44,
          y: 1006,
          width: 1460,
          height: 610,
        },
        {
          id: "b2-plan-render",
          label: "3D Top-Down Floor Plan Render",
          kind: "render",
          sourceViewName: "floor-plan",
          png: viewMap.get("floor-plan"),
          x: 1528,
          y: 128,
          width: 828,
          height: 480,
          caption: "02.3 · 3D ORTHOGRAPHIC FLOOR PLAN",
        },
        {
          id: "b2-rooms-render",
          label: "Cutaway Axonometric Rooms",
          kind: "render",
          sourceViewName: "rooms",
          png: viewMap.get("rooms"),
          x: 1528,
          y: 626,
          width: 828,
          height: 480,
          caption: "02.4 · INTERIOR SPATIAL VOLUMES & CIRCULATION",
        },
        {
          id: "b2-side-render",
          label: "Side Elevation",
          kind: "render",
          sourceViewName: "side-elevation",
          png: viewMap.get("side-elevation"),
          x: 1528,
          y: 1124,
          width: 828,
          height: 492,
          caption: "02.5 · EAST SIDE ELEVATION — 10° SHED ROOF FALL",
        },
      ],
    },
    {
      boardNumber: 3,
      title: "03 · Environmental & Tectonic Assembly",
      subtitle: "Rule-Based Passive Strategy, Material Logic & Exploded CLT Axonometric",
      orientation: "landscape",
      widthPx: 2400,
      heightPx: 1700,
      sections: [
        {
          heading: "Material Comparison (Low-Carbon & Disassembly)",
          body: environmental.materialsCompared
            .map(
              (m) =>
                `${m.name}: ${m.environmentalConsiderations} Assembly: ${m.constructionImplications}`,
            )
            .join(" | "),
        },
        {
          heading: "Structural & Disassembly Logic",
          body: `${structural.foundationConcept} ${structural.prefabAndDisassembly} ${structural.disclaimer}`,
        },
      ],
      panels: [
        {
          id: "b3-env-exploded",
          label: "Passive Environmental & Exploded Axonometric",
          kind: "diagram",
          svg: envExplodedSvg,
          x: 44,
          y: 128,
          width: 1380,
          height: 1488,
        },
        {
          id: "b3-section-render",
          label: "3D Architectural Section Render",
          kind: "render",
          sourceViewName: "section",
          png: viewMap.get("section"),
          x: 1450,
          y: 128,
          width: 906,
          height: 530,
          caption: "03.2 · 3D SECTIONAL CUT — CLERESTORY DAYLIGHT & CROSS-VENTILATION",
        },
      ],
    },
    {
      boardNumber: 4,
      title: "04 · Architectural Detailing & Competition Readiness",
      subtitle: "Conceptual 1:10 Envelope Junctions, Assembly Sequence & IFA Scorecard",
      orientation: "landscape",
      widthPx: 2400,
      heightPx: 1700,
      sections: [],
      panels: [
        {
          id: "b4-wall-detail",
          label: "Wall Section 1:10 & Modular Construction Sequence",
          kind: "detail",
          svg: wallDetailSvg,
          x: 44,
          y: 128,
          width: 1380,
          height: 1488,
        },
        {
          id: "b4-detail-render",
          label: "3D Facade & Louver Joinery Detail",
          kind: "render",
          sourceViewName: "details",
          png: viewMap.get("details"),
          x: 1450,
          y: 128,
          width: 906,
          height: 640,
          caption: "04.2 · 3D LOUVER, GLAZING FRAME & CLADDING DETAIL",
        },
        {
          id: "b4-scorecard",
          label: "Full 6-Category IFA Evaluation Scorecard",
          kind: "diagram",
          svg: scorecardSvg,
          x: 1450,
          y: 788,
          width: 906,
          height: 828,
        },
      ],
    },
  ];

  return composePresentationBoards(boards);
}

export function validateBoardVisualQuality(
  boards: RenderedPresentationBoard[],
): BoardVisualQualityReport {
  const checks: BoardVisualQualityReport["checks"] = [];
  const defects: string[] = [];

  // 0. Exact 4-board numbering (1, 2, 3, 4), unique titles, and unique SHA-256 hashes
  const seenNumbers = new Set<number>();
  const duplicateBoardNumbers: number[] = [];
  const seenTitles = new Set<string>();
  const duplicateTitles: string[] = [];
  const seenHashes = new Set<string>();
  const duplicateHashes: string[] = [];

  for (const b of boards) {
    if (seenNumbers.has(b.boardNumber)) {
      duplicateBoardNumbers.push(b.boardNumber);
    }
    seenNumbers.add(b.boardNumber);

    const normTitle = b.title.trim().toLowerCase();
    if (seenTitles.has(normTitle)) {
      duplicateTitles.push(b.title);
    }
    seenTitles.add(normTitle);

    if (seenHashes.has(b.sha256)) {
      duplicateHashes.push(`B0${b.boardNumber}:${b.sha256.slice(0, 12)}`);
    }
    seenHashes.add(b.sha256);
  }

  const missingNumbers = ([1, 2, 3, 4] as const).filter((n) => !seenNumbers.has(n));
  const numberingOk =
    boards.length === 4 &&
    duplicateBoardNumbers.length === 0 &&
    missingNumbers.length === 0 &&
    duplicateTitles.length === 0 &&
    duplicateHashes.length === 0;

  checks.push({
    id: "four-distinct-boards",
    label: "Exactly 4 distinct boards (1, 2, 3, 4), unique titles & SHA-256 hashes",
    passed: numberingOk,
    detail: numberingOk
      ? "Boards 01–04 present with unique titles and SHA-256 hashes."
      : `Duplicates/missing: nums=[${duplicateBoardNumbers.join(",")}], missing=[${missingNumbers.join(",")}], titles=[${duplicateTitles.join(",")}], hashes=[${duplicateHashes.join(",")}]`,
  });
  if (!numberingOk) {
    defects.push(
      `Board uniqueness/numbering check failed (missing=[${missingNumbers.join(",")}], dupNums=[${duplicateBoardNumbers.join(",")}], dupTitles=[${duplicateTitles.join(",")}], dupHashes=[${duplicateHashes.join(",")}]).`,
    );
  }

  // 1. High-resolution & aspect ratio check
  const resOk = boards.every(
    (b) => b.widthPx >= 1800 && b.heightPx >= 1200 && b.widthPx > b.heightPx,
  );
  checks.push({
    id: "resolution-aspect",
    label: "High-resolution landscape composition (>=1800×1200)",
    passed: resOk,
    detail: boards.map((b) => `B0${b.boardNumber}: ${b.widthPx}×${b.heightPx}`).join(", "),
  });
  if (!resOk) defects.push("One or more boards below minimum 1800×1200 resolution.");

  // 2. Image repetition check (no duplicated 3D source views across boards)
  const seenViews = new Map<string, number>();
  const duplicateSourceViews: string[] = [];
  for (const b of boards) {
    for (const v of b.sourceViewNames) {
      if (seenViews.has(v)) {
        duplicateSourceViews.push(`${v} (boards ${seenViews.get(v)} & ${b.boardNumber})`);
      } else {
        seenViews.set(v, b.boardNumber);
      }
    }
  }
  const diversityOk = duplicateSourceViews.length === 0;
  checks.push({
    id: "image-diversity",
    label: "No repeated 3D views across boards",
    passed: diversityOk,
    detail: diversityOk
      ? `${seenViews.size} unique 3D/orthographic views distributed across 4 boards.`
      : `Duplicates: ${duplicateSourceViews.join("; ")}`,
  });
  if (!diversityOk) defects.push(`Repeated 3D views: ${duplicateSourceViews.join("; ")}`);

  // 3. Required drawing & diagram categories across the 4-board set
  const allLabels = boards.flatMap((b) => b.panelLabels).join(" | ").toLowerCase();
  const requiredKeywords = [
    { key: "perspective", label: "Exterior 3D perspective" },
    { key: "site plan", label: "Site plan & context" },
    { key: "massing", label: "Massing evolution" },
    { key: "floor plan", label: "Annotated floor plan" },
    { key: "section", label: "Architectural section" },
    { key: "roof plan", label: "Roof plan" },
    { key: "environmental", label: "Environmental diagram" },
    { key: "wall section", label: "1:10 wall section & junctions" },
    { key: "scorecard", label: "Full 6-category scorecard" },
  ];
  const missingCategories = requiredKeywords
    .filter((k) => !allLabels.includes(k.key))
    .map((k) => k.label);

  const catsOk = missingCategories.length === 0;
  checks.push({
    id: "required-drawings",
    label: "All required architectural drawing & diagram categories present",
    passed: catsOk,
    detail: catsOk
      ? "All 9 required drawing/diagram categories present."
      : `Missing: ${missingCategories.join(", ")}`,
  });
  if (!catsOk) defects.push(`Missing categories: ${missingCategories.join(", ")}`);

  // 4. JPEG format & <= 10 MB
  const jpegOk = boards.every(
    (b) =>
      b.format === "jpeg" &&
      b.jpeg[0] === 0xff &&
      b.jpeg[1] === 0xd8 &&
      b.byteLength <= 10 * 1024 * 1024,
  );
  checks.push({
    id: "jpeg-bounds",
    label: "Valid JPEG format & <= 10 MB per board",
    passed: jpegOk,
    detail: boards
      .map((b) => `B0${b.boardNumber}: ${(b.byteLength / 1024).toFixed(0)} KB`)
      .join(", "),
  });
  if (!jpegOk) defects.push("JPEG format or 10 MB limit failed.");

  return {
    passed: defects.length === 0,
    checks,
    duplicateBoardNumbers,
    duplicateTitles,
    duplicateHashes,
    duplicateSourceViews,
    missingCategories,
    defects,
  };
}

/**
 * Clean-export all 4 verified boards to a directory, removing any stale board-*.jpg files first.
 */
export function exportCompetitionBoardsToDir(
  boards: RenderedPresentationBoard[],
  outDir: string,
): { files: string[]; hashes: Record<string, string> } {
  const quality = validateBoardVisualQuality(boards);
  if (!quality.passed) {
    throw new Error(
      `Refusing to export invalid/duplicate competition boards: ${quality.defects.join(" | ")}`,
    );
  }

  fs.mkdirSync(outDir, { recursive: true });
  for (const entry of fs.readdirSync(outDir)) {
    if (/^board-\d+\.jpe?g$/i.test(entry)) {
      fs.unlinkSync(path.join(outDir, entry));
    }
  }

  const files: string[] = [];
  const hashes: Record<string, string> = {};
  for (const b of boards) {
    const filename = `board-0${b.boardNumber}.jpg`;
    const filePath = path.join(outDir, filename);
    fs.writeFileSync(filePath, b.jpeg);
    const writtenHash = crypto
      .createHash("sha256")
      .update(fs.readFileSync(filePath))
      .digest("hex");
    if (writtenHash !== b.sha256) {
      throw new Error(`Hash mismatch after writing ${filename}`);
    }
    files.push(filePath);
    hashes[filename] = writtenHash;
  }

  return { files, hashes };
}

const ANONYMITY_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "Email address", regex: /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i },
  {
    label: "Personal/team attribution",
    regex: /\b(designed by|authored by|architect:|studio name:|university of|institute of)\b/i,
  },
  {
    label: "Phone number",
    regex: /\b(\+?\d{1,3}[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/,
  },
];

export function validateCompetitionSubmission(params: {
  boards: RenderedPresentationBoard[];
  boardTexts: string[];
  aiToolsUsed: string[];
  aiDisclosureText?: string;
  containsAnimationOrVideo?: boolean;
  language?: string;
}): SubmissionValidationReport {
  const {
    boards,
    boardTexts,
    aiToolsUsed,
    aiDisclosureText,
    containsAnimationOrVideo = false,
    language = "English",
  } = params;

  const checks: SubmissionValidationReport["checks"] = [];
  const blockers: string[] = [];
  const anonymityViolations: string[] = [];

  const countOk = boards.length >= 1 && boards.length <= 4;
  checks.push({
    id: "board-count",
    label: "Board count (1–4 boards)",
    passed: countOk,
    detail: `${boards.length} board(s) supplied (maximum 4).`,
  });
  if (!countOk) blockers.push(`Board count must be 1–4, got ${boards.length}.`);

  const maxBytes = 10 * 1024 * 1024;
  const formatAndSizeOk = boards.every(
    (b) =>
      b.format === "jpeg" &&
      b.jpeg.length > 2 &&
      b.jpeg[0] === 0xff &&
      b.jpeg[1] === 0xd8 &&
      b.byteLength <= maxBytes,
  );
  checks.push({
    id: "jpeg-and-size",
    label: "JPEG format & <= 10 MB per board",
    passed: formatAndSizeOk,
    detail: boards
      .map(
        (b) =>
          `Board 0${b.boardNumber}: ${(b.byteLength / (1024 * 1024)).toFixed(2)} MB`,
      )
      .join("; "),
  });
  if (!formatAndSizeOk) {
    blockers.push("One or more boards failed JPEG magic-byte or 10 MB limit check.");
  }

  const staticOk = !containsAnimationOrVideo;
  checks.push({
    id: "static-imagery",
    label: "Static imagery only (no video/animation)",
    passed: staticOk,
    detail: staticOk ? "Static JPEG boards only." : "Video or animated content detected.",
  });
  if (!staticOk) blockers.push("Animated or video media is prohibited.");

  const langOk = /^english$/i.test(language.trim());
  checks.push({
    id: "language-english",
    label: "Submission language: English",
    passed: langOk,
    detail: `Declared language: ${language}`,
  });
  if (!langOk) blockers.push(`Submission text must be in English (got "${language}").`);

  for (let i = 0; i < boardTexts.length; i++) {
    const txt = boardTexts[i];
    for (const pat of ANONYMITY_PATTERNS) {
      const m = txt.match(pat.regex);
      if (m) {
        anonymityViolations.push(
          `Board/Text #${i + 1}: ${pat.label} detected ("${m[0]}")`,
        );
      }
    }
  }
  const anonOk = anonymityViolations.length === 0;
  checks.push({
    id: "anonymity",
    label: "Anonymity compliance (no author/firm/email)",
    passed: anonOk,
    detail: anonOk ? "No identifying metadata found." : anonymityViolations.join("; "),
  });
  if (!anonOk) blockers.push(...anonymityViolations);

  const aiDisclosedOk =
    aiToolsUsed.length === 0 ||
    (Boolean(aiDisclosureText && aiDisclosureText.trim().length > 10) &&
      aiToolsUsed.every((t) =>
        aiDisclosureText!.toLowerCase().includes(t.toLowerCase()),
      ));
  checks.push({
    id: "ai-disclosure",
    label: "AI tool usage disclosure",
    passed: aiDisclosedOk,
    detail: aiDisclosedOk
      ? `Disclosed: ${aiToolsUsed.join(", ") || "None used"}`
      : "AI tools were used without complete explicit disclosure.",
  });
  if (!aiDisclosedOk) {
    blockers.push("Incomplete AI-tool usage disclosure for competition submission.");
  }

  return {
    readyForSubmission: blockers.length === 0,
    checks,
    anonymityViolations,
    aiToolsDisclosed: aiToolsUsed,
    blockers,
  };
}
