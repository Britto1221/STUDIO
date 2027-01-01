import type { AiArchitecturalSpec } from "@/lib/3d-engine/ai-architect";
import type {
  CompactSpaceProgramEvaluation,
  EnvironmentalEvaluation,
  SiteAnalysisResult,
  StructuralFeasibilityReport,
} from "./types";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Board 01: Site Plan & Context Diagram derived from AiArchitecturalSpec + SiteAnalysisResult.
 */
export function renderSiteAndContextDiagramSvg(
  spec: AiArchitecturalSpec,
  site: SiteAnalysisResult,
  width = 980,
  height = 540,
): string {
  const plotW = spec.site?.siteWidthM ?? 9.0;
  const plotD = spec.site?.siteDepthM ?? 8.0;
  const bW = spec.footprint.lengthM;
  const bD = spec.footprint.widthM;
  const terrace = spec.site?.terrace;

  const pad = 64;
  const drawW = width - pad * 2 - 220;
  const drawH = height - pad * 2 - 30;
  const scale = Math.min(drawW / plotW, drawH / plotD);

  const pxPlotW = plotW * scale;
  const pxPlotD = plotD * scale;
  const ox = pad + (drawW - pxPlotW) / 2;
  const oy = pad + 26 + (drawH - pxPlotD) / 2;

  const pxBW = bW * scale;
  const pxBD = bD * scale;
  const bx = ox + (pxPlotW - pxBW) / 2;
  const by = oy + (pxPlotD - pxBD) / 2 - 18;

  const terraceSvg = terrace
    ? `<rect x="${ox + pxPlotW / 2 + (terrace.x - terrace.width / 2) * scale}" y="${by + pxBD}" width="${terrace.width * scale}" height="${terrace.depth * scale}" fill="#D8C8B0" fill-opacity="0.55" stroke="#5C4D3C" stroke-width="1.5" stroke-dasharray="4 3"/>
       <text x="${ox + pxPlotW / 2 + terrace.x * scale}" y="${by + pxBD + (terrace.depth * scale) / 2 + 5}" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" fill="#3D342A">TIMBER DECK (${r2(terrace.width * terrace.depth)} m² EXCL.)</text>`
    : "";

  const legendX = width - 230;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#FFFFFF"/>
  <rect x="0" y="0" width="${width}" height="${height}" fill="none" stroke="#D6D1C7" stroke-width="1.5"/>
  <text x="20" y="30" font-family="Georgia, serif" font-size="18" font-weight="700" fill="#263D32">SITE PLAN &amp; URBAN INFILL CONTEXT</text>
  <text x="20" y="50" font-family="Arial, sans-serif" font-size="12" fill="#686C65">PLOT: ${plotW.toFixed(1)} m × ${plotD.toFixed(1)} m (${site.needsHypotheticalConfirmation ? "HYPOTHETICAL INFILL" : "MEASURED"}) · SCALE 1:100</text>

  <!-- Neighboring Urban Fabric Envelope -->
  <rect x="${ox - 28}" y="${oy}" width="22" height="${pxPlotD}" fill="#EAE6DD" stroke="#9C978B" stroke-width="1"/>
  <text x="${ox - 17}" y="${oy + pxPlotD / 2}" text-anchor="middle" transform="rotate(-90 ${ox - 17} ${oy + pxPlotD / 2})" font-family="Arial, sans-serif" font-size="11" fill="#686C65">ADJACENT PARTY WALL</text>
  <rect x="${ox + pxPlotW + 6}" y="${oy}" width="22" height="${pxPlotD}" fill="#EAE6DD" stroke="#9C978B" stroke-width="1"/>
  <text x="${ox + pxPlotW + 17}" y="${oy + pxPlotD / 2}" text-anchor="middle" transform="rotate(90 ${ox + pxPlotW + 17} ${oy + pxPlotD / 2})" font-family="Arial, sans-serif" font-size="11" fill="#686C65">ADJACENT INFILL LOT</text>

  <!-- Site Boundary -->
  <rect x="${ox}" y="${oy}" width="${pxPlotW}" height="${pxPlotD}" fill="#F3F0E8" stroke="#263D32" stroke-width="2" stroke-dasharray="10 5"/>
  <!-- Street / Access -->
  <rect x="${ox - 28}" y="${oy + pxPlotD + 8}" width="${pxPlotW + 56}" height="28" fill="#E3DFD5"/>
  <text x="${ox + pxPlotW / 2}" y="${oy + pxPlotD + 26}" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#252724">PEDESTRIAN / URBAN STREET ACCESS (SOUTH)</text>

  <!-- Building Footprint -->
  <rect x="${bx}" y="${by}" width="${pxBW}" height="${pxBD}" fill="#263D32" fill-opacity="0.16" stroke="#263D32" stroke-width="2.5"/>
  <text x="${bx + pxBW / 2}" y="${by + pxBD / 2 - 4}" text-anchor="middle" font-family="Georgia, serif" font-size="15" font-weight="700" fill="#263D32">28.0 m² MODULE</text>
  <text x="${bx + pxBW / 2}" y="${by + pxBD / 2 + 16}" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" fill="#252724">${bW.toFixed(1)} m × ${bD.toFixed(1)} m · H=${spec.footprint.totalHeightM.toFixed(1)} m</text>

  ${terraceSvg}

  <!-- Sun Path Arc -->
  <path d="M ${bx - 20} ${by + pxBD + 42} Q ${bx + pxBW / 2} ${by + pxBD + 72} ${bx + pxBW + 20} ${by + pxBD + 42}" fill="none" stroke="#C47D2B" stroke-width="2" stroke-dasharray="5 4"/>
  <circle cx="${bx + pxBW * 0.72}" cy="${by + pxBD + 54}" r="6" fill="#C47D2B"/>
  <text x="${bx + pxBW * 0.72 + 12}" y="${by + pxBD + 58}" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#9A5E18">SOLAR EXPOSURE</text>

  <!-- Prevailing Wind Vector -->
  <line x1="${ox + 16}" y1="${oy + 22}" x2="${ox + 78}" y2="${oy + 52}" stroke="#2F6F8F" stroke-width="2.2"/>
  <polygon points="${ox + 78},${oy + 52} ${ox + 68},${oy + 52} ${ox + 73},${oy + 43}" fill="#2F6F8F"/>
  <text x="${ox + 16}" y="${oy + 14}" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#2F6F8F">WIND / VENTILATION</text>

  <!-- North Arrow & Scale Bar -->
  <g transform="translate(${legendX}, 68)">
    <circle cx="22" cy="22" r="18" fill="none" stroke="#263D32" stroke-width="1.5"/>
    <polygon points="22,6 16,26 22,22 28,26" fill="#263D32"/>
    <text x="22" y="54" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#263D32">N</text>
  </g>

  <g transform="translate(${legendX}, 150)">
    <text x="0" y="0" font-family="Georgia, serif" font-size="14" font-weight="700" fill="#263D32">CONTEXT NOTES</text>
    <text x="0" y="22" font-family="Arial, sans-serif" font-size="12" fill="#252724">• Zero concrete slab (screw-piles)</text>
    <text x="0" y="42" font-family="Arial, sans-serif" font-size="12" fill="#252724">• 1.0 m+ perimeter daylight setback</text>
    <text x="0" y="62" font-family="Arial, sans-serif" font-size="12" fill="#252724">• Bioswale &amp; permeable gravel edge</text>
    <text x="0" y="82" font-family="Arial, sans-serif" font-size="12" fill="#252724">• Alley-deliverable 2.4 m cassettes</text>
  </g>

  <!-- Scale bar -->
  <g transform="translate(20, ${height - 28})">
    <line x1="0" y1="8" x2="120" y2="8" stroke="#252724" stroke-width="2"/>
    <line x1="0" y1="3" x2="0" y2="13" stroke="#252724" stroke-width="2"/>
    <line x1="60" y1="3" x2="60" y2="13" stroke="#252724" stroke-width="2"/>
    <line x1="120" y1="3" x2="120" y2="13" stroke="#252724" stroke-width="2"/>
    <text x="0" y="-2" font-family="Arial, sans-serif" font-size="11" fill="#252724">0 m</text>
    <text x="56" y="-2" font-family="Arial, sans-serif" font-size="11" fill="#252724">2 m</text>
    <text x="114" y="-2" font-family="Arial, sans-serif" font-size="11" fill="#252724">4 m</text>
  </g>
</svg>`;
}

/**
 * Board 01: 3-step Massing Evolution Diagram.
 */
export function renderMassingEvolutionSvg(
  spec: AiArchitecturalSpec,
  width = 980,
  height = 290,
): string {
  const steps = [
    {
      num: "01",
      title: "28 m² Compact Envelope",
      desc: `${spec.footprint.lengthM.toFixed(1)} m × ${spec.footprint.widthM.toFixed(1)} m pure CLT volume`,
      draw: (cx: number, cy: number) =>
        `<polygon points="${cx - 55},${cy + 10} ${cx},${cy - 18} ${cx + 55},${cy + 10} ${cx},${cy + 38}" fill="#E6E2D9" stroke="#263D32" stroke-width="1.8"/>
         <polygon points="${cx - 55},${cy + 10} ${cx},${cy + 38} ${cx},${cy + 78} ${cx - 55},${cy + 50}" fill="#D0C9BC" stroke="#263D32" stroke-width="1.8"/>
         <polygon points="${cx + 55},${cy + 10} ${cx},${cy + 38} ${cx},${cy + 78} ${cx + 55},${cy + 50}" fill="#B8B0A0" stroke="#263D32" stroke-width="1.8"/>`,
    },
    {
      num: "02",
      title: "Shed Roof & Clerestory Lift",
      desc: `10° roof tilted to ${spec.footprint.totalHeightM.toFixed(1)} m for daylight`,
      draw: (cx: number, cy: number) =>
        `<polygon points="${cx - 58},${cy + 2} ${cx},${cy - 32} ${cx + 58},${cy + 8} ${cx},${cy + 38}" fill="#3C4640" stroke="#263D32" stroke-width="1.8"/>
         <polygon points="${cx - 55},${cy + 4} ${cx},${cy + 38} ${cx},${cy + 78} ${cx - 55},${cy + 50}" fill="#D8C8B0" stroke="#263D32" stroke-width="1.8"/>
         <polygon points="${cx + 55},${cy + 10} ${cx},${cy + 38} ${cx},${cy + 78} ${cx + 55},${cy + 50}" fill="#B8A992" stroke="#263D32" stroke-width="1.8"/>
         <polygon points="${cx - 42},${cy + 18} ${cx - 10},${cy + 36} ${cx - 10},${cy + 46} ${cx - 42},${cy + 28}" fill="#6AA1B8" stroke="#263D32" stroke-width="1.2"/>`,
    },
    {
      num: "03",
      title: "Canopy, Louvers & Deck",
      desc: "0.6 m overhang, shading fins & 9 m² deck",
      draw: (cx: number, cy: number) =>
        `<polygon points="${cx - 66},${cy + 46} ${cx},${cy + 80} ${cx + 24},${cy + 68} ${cx - 42},${cy + 34}" fill="#C7A67B" stroke="#5C4D3C" stroke-width="1.5"/>
         <polygon points="${cx - 62},${cy} ${cx},${cy - 34} ${cx + 62},${cy + 8} ${cx},${cy + 40}" fill="#3C4640" stroke="#263D32" stroke-width="1.8"/>
         <polygon points="${cx - 55},${cy + 4} ${cx},${cy + 38} ${cx},${cy + 78} ${cx - 55},${cy + 50}" fill="#D8C8B0" stroke="#263D32" stroke-width="1.8"/>
         <polygon points="${cx + 55},${cy + 10} ${cx},${cy + 38} ${cx},${cy + 78} ${cx + 55},${cy + 50}" fill="#B8A992" stroke="#263D32" stroke-width="1.8"/>
         <line x1="${cx - 38}" y1="${cy + 32}" x2="${cx - 14}" y2="${cy + 45}" stroke="#5C4D3C" stroke-width="2"/>
         <line x1="${cx - 38}" y1="${cy + 40}" x2="${cx - 14}" y2="${cy + 53}" stroke="#5C4D3C" stroke-width="2"/>`,
    },
  ];

  const colW = width / 3;
  const parts = steps.map((s, i) => {
    const cx = colW * i + colW / 2;
    return `<g>
      <text x="${colW * i + 22}" y="64" font-family="Georgia, serif" font-size="15" font-weight="700" fill="#263D32">${s.num} · ${esc(s.title)}</text>
      <text x="${colW * i + 22}" y="84" font-family="Arial, sans-serif" font-size="12" fill="#5A5E57">${esc(s.desc)}</text>
      ${s.draw(cx, 145)}
      ${i < 2 ? `<line x1="${colW * (i + 1)}" y1="45" x2="${colW * (i + 1)}" y2="${height - 16}" stroke="#E6E2D9" stroke-width="1.5"/>` : ""}
    </g>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#FFFFFF"/>
  <rect x="0" y="0" width="${width}" height="${height}" fill="none" stroke="#D6D1C7" stroke-width="1.5"/>
  <text x="20" y="30" font-family="Georgia, serif" font-size="17" font-weight="700" fill="#263D32">MASSING EVOLUTION &amp; TECTONIC LOGIC</text>
  ${parts.join("\n")}
</svg>`;
}

/**
 * Board 02: Scale-Coordinated Annotated Floor Plan from AiArchitecturalSpec.
 */
export function renderAnnotatedFloorPlanSvg(
  spec: AiArchitecturalSpec,
  spacePlan: CompactSpaceProgramEvaluation,
  width = 1120,
  height = 680,
): string {
  const bW = spec.footprint.lengthM;
  const bD = spec.footprint.widthM;
  const wallT = spec.footprint.wallThicknessM;

  const padL = 70;
  const padT = 86;
  const planAreaW = 700;
  const planAreaH = 440;
  const scale = Math.min(planAreaW / (bW + 1.6), planAreaH / (bD + 2.8));

  const pxW = bW * scale;
  const pxD = bD * scale;
  const pxWall = Math.max(4, wallT * scale);
  const ox = padL + (planAreaW - pxW) / 2;
  const oy = padT + 20;

  const toX = (xM: number) => ox + (xM + bW / 2) * scale;
  const toY = (zM: number) => oy + (zM + bD / 2) * scale;

  const roomsSvg = spec.rooms
    .map((rm) => {
      const rx = toX(rm.x - rm.width / 2);
      const ry = toY(rm.z - rm.depth / 2);
      const rw = rm.width * scale;
      const rd = rm.depth * scale;
      const area = r2(rm.width * rm.depth);
      const shortName =
        rw < 115
          ? rm.name.replace(/Galley Kitchen.*/i, "Kitchen").replace(/Compact Wet Core/i, "Bath/WC")
          : rm.name.split("&")[0].trim();
      const fontSize = rw < 115 ? 11 : 13;
      const dimText = rw < 100 ? `${area} m²` : `${rm.width.toFixed(1)}×${rm.depth.toFixed(1)}m (${area}m²)`;
      return `<g>
        <rect x="${rx}" y="${ry}" width="${rw}" height="${rd}" fill="#F8F6F0" stroke="#777A73" stroke-width="1.2"/>
        <text x="${rx + rw / 2}" y="${ry + rd / 2 - 4}" text-anchor="middle" font-family="Georgia, serif" font-size="${fontSize}" font-weight="700" fill="#252724">${esc(shortName)}</text>
        <text x="${rx + rw / 2}" y="${ry + rd / 2 + 12}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" fill="#555A52">${dimText}</text>
      </g>`;
    })
    .join("\n");

  const openingsSvg = spec.openings
    .map((op) => {
      const cx = toX(op.x);
      const cy = toY(op.z);
      const len = op.width * scale;
      const isWin = op.kind === "window";
      const color = isWin ? "#2F6F8F" : "#C47D2B";
      if (op.axis === "z") {
        const labelY = op.id.includes("clerestory") ? cy + pxWall / 2 + 13 : cy - pxWall / 2 - 6;
        return `<rect x="${cx - len / 2}" y="${cy - pxWall / 2}" width="${len}" height="${pxWall}" fill="${color}" stroke="#FFFFFF" stroke-width="1"/>
                <text x="${cx}" y="${labelY}" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="700" fill="${color}">${esc(op.id)} (${op.width.toFixed(2)}m)</text>`;
      }
      return `<rect x="${cx - pxWall / 2}" y="${cy - len / 2}" width="${pxWall}" height="${len}" fill="${color}" stroke="#FFFFFF" stroke-width="1"/>
              <text x="${cx + pxWall / 2 + 6}" y="${cy + 3}" font-family="Arial, sans-serif" font-size="10" font-weight="700" fill="${color}">${esc(op.id)} (${op.width.toFixed(2)}m)</text>`;
    })
    .join("\n");

  const terrace = spec.site?.terrace;
  const terraceSvg = terrace
    ? `<rect x="${toX(terrace.x - terrace.width / 2)}" y="${oy + pxD}" width="${terrace.width * scale}" height="${terrace.depth * scale}" fill="#E6DEC8" stroke="#5C4D3C" stroke-width="1.5" stroke-dasharray="5 3"/>
       <text x="${toX(terrace.x)}" y="${oy + pxD + (terrace.depth * scale) / 2 + 4}" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#5C4D3C">EXTERIOR TIMBER DECK · ${terrace.width.toFixed(1)} × ${terrace.depth.toFixed(1)} m (${r2(terrace.width * terrace.depth)} m² EXCLUDED)</text>`
    : "";

  // Area statement sidebar on right of floor plan
  const tableX = 790;
  const rows = spacePlan.spaces
    .map(
      (s, idx) =>
        `<text x="${tableX}" y="${160 + idx * 24}" font-family="Arial, sans-serif" font-size="12" fill="#252724">${esc(s.name.slice(0, 26))}</text>
         <text x="${width - 24}" y="${160 + idx * 24}" text-anchor="end" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#263D32">${s.areaSqM.toFixed(2)} m²</text>`,
    )
    .join("\n");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#FFFFFF"/>
  <rect x="0" y="0" width="${width}" height="${height}" fill="none" stroke="#D6D1C7" stroke-width="1.5"/>
  <text x="20" y="32" font-family="Georgia, serif" font-size="19" font-weight="700" fill="#263D32">ANNOTATED GROUND FLOOR PLAN · SCALE 1:50</text>
  <text x="20" y="54" font-family="Arial, sans-serif" font-size="12" fill="#686C65">WALL THICKNESS: ${(wallT * 1000).toFixed(0)} mm CLT CASSETTE · GROSS ENCLOSED: ${spacePlan.grossFloorAreaSqM.toFixed(2)} m² · SECTION CUT A–A'</text>

  <!-- Outer CLT Envelope -->
  <rect x="${ox}" y="${oy}" width="${pxW}" height="${pxD}" fill="#ECE8DF" stroke="#252724" stroke-width="${pxWall}"/>
  ${roomsSvg}
  ${openingsSvg}
  ${terraceSvg}

  <!-- Dimension Lines -->
  <line x1="${ox}" y1="${oy - 22}" x2="${ox + pxW}" y2="${oy - 22}" stroke="#252724" stroke-width="1.4"/>
  <text x="${ox + pxW / 2}" y="${oy - 28}" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#252724">${bW.toFixed(2)} m OVERALL LENGTH</text>
  <line x1="${ox - 24}" y1="${oy}" x2="${ox - 24}" y2="${oy + pxD}" stroke="#252724" stroke-width="1.4"/>
  <text x="${ox - 32}" y="${oy + pxD / 2}" text-anchor="middle" transform="rotate(-90 ${ox - 32} ${oy + pxD / 2})" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#252724">${bD.toFixed(2)} m WIDTH</text>

  <!-- Section Marker A-A' -->
  <line x1="${ox - 16}" y1="${oy + pxD * 0.48}" x2="${ox + pxW + 16}" y2="${oy + pxD * 0.48}" stroke="#B33A2B" stroke-width="1.8" stroke-dasharray="8 4"/>
  <circle cx="${ox - 16}" cy="${oy + pxD * 0.48}" r="11" fill="#B33A2B"/>
  <text x="${ox - 16}" y="${oy + pxD * 0.48 + 4}" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#FFFFFF">A</text>
  <circle cx="${ox + pxW + 16}" cy="${oy + pxD * 0.48}" r="11" fill="#B33A2B"/>
  <text x="${ox + pxW + 16}" y="${oy + pxD * 0.48 + 4}" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#FFFFFF">A'</text>

  <!-- Area Statement Panel -->
  <line x1="770" y1="74" x2="770" y2="${height - 20}" stroke="#E6E2D9" stroke-width="1.5"/>
  <text x="${tableX}" y="102" font-family="Georgia, serif" font-size="16" font-weight="700" fill="#263D32">AREA STATEMENT</text>
  <line x1="${tableX}" y1="116" x2="${width - 24}" y2="116" stroke="#263D32" stroke-width="1.5"/>
  <text x="${tableX}" y="138" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#686C65">PROGRAM ZONE</text>
  <text x="${width - 24}" y="138" text-anchor="end" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#686C65">NET AREA</text>
  ${rows}
  <line x1="${tableX}" y1="276" x2="${width - 24}" y2="276" stroke="#D6D1C7" stroke-width="1.2"/>
  <text x="${tableX}" y="300" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#252724">Net Usable Area</text>
  <text x="${width - 24}" y="300" text-anchor="end" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#263D32">${spacePlan.netUsableAreaSqM.toFixed(2)} m²</text>
  <text x="${tableX}" y="324" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#252724">Gross Enclosed Area</text>
  <text x="${width - 24}" y="324" text-anchor="end" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#263D32">${spacePlan.grossFloorAreaSqM.toFixed(2)} m²</text>
  <text x="${tableX}" y="348" font-family="Arial, sans-serif" font-size="12" fill="#5C4D3C">Excluded Outdoor Deck</text>
  <text x="${width - 24}" y="348" text-anchor="end" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#5C4D3C">${spacePlan.excludedOutdoorAreaSqM.toFixed(2)} m²</text>
  <text x="${tableX}" y="372" font-family="Arial, sans-serif" font-size="12" fill="#5A5E57">Circulation Ratio</text>
  <text x="${width - 24}" y="372" text-anchor="end" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#263D32">${(spacePlan.circulationRatio * 100).toFixed(0)}%</text>

  <!-- North Arrow + Scale Bar -->
  <g transform="translate(26, ${height - 56})">
    <line x1="0" y1="24" x2="150" y2="24" stroke="#252724" stroke-width="2"/>
    <line x1="0" y1="18" x2="0" y2="30" stroke="#252724" stroke-width="2"/>
    <line x1="75" y1="18" x2="75" y2="30" stroke="#252724" stroke-width="2"/>
    <line x1="150" y1="18" x2="150" y2="30" stroke="#252724" stroke-width="2"/>
    <text x="0" y="12" font-family="Arial, sans-serif" font-size="11" fill="#252724">0 m</text>
    <text x="70" y="12" font-family="Arial, sans-serif" font-size="11" fill="#252724">2.5 m</text>
    <text x="144" y="12" font-family="Arial, sans-serif" font-size="11" fill="#252724">5 m</text>
  </g>
</svg>`;
}

/**
 * Board 02: Annotated Cross-Section A-A' + Roof Plan.
 */
export function renderSectionAndRoofPlanSvg(
  spec: AiArchitecturalSpec,
  width = 1120,
  height = 420,
): string {
  const bW = spec.footprint.lengthM;
  const bH = spec.footprint.totalHeightM;
  const overhang = spec.roof.overhangM ?? 0.6;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#FFFFFF"/>
  <rect x="0" y="0" width="${width}" height="${height}" fill="none" stroke="#D6D1C7" stroke-width="1.5"/>

  <!-- Left: Cross Section A-A' -->
  <text x="20" y="30" font-family="Georgia, serif" font-size="17" font-weight="700" fill="#263D32">LONGITUDINAL SECTION A–A' · SCALE 1:50</text>
  <text x="20" y="48" font-family="Arial, sans-serif" font-size="11" fill="#686C65">RIDGE HEIGHT: ${bH.toFixed(2)} m · OVERHANG: ${overhang.toFixed(2)} m · SCREW-PILE CLEARANCE: 0.30 m</text>

  <!-- Ground line -->
  <line x1="40" y1="340" x2="520" y2="340" stroke="#5C4D3C" stroke-width="2.5"/>
  <!-- Helical Screw-Piles -->
  <rect x="95" y="325" width="10" height="45" fill="#6D6A63"/>
  <rect x="275" y="325" width="10" height="45" fill="#6D6A63"/>
  <rect x="445" y="325" width="10" height="45" fill="#6D6A63"/>
  <!-- Floor Cassette -->
  <rect x="80" y="310" width="390" height="16" fill="#D8C8B0" stroke="#252724" stroke-width="1.5"/>
  <!-- CLT Walls -->
  <rect x="80" y="130" width="14" height="180" fill="#C4B299" stroke="#252724" stroke-width="1.5"/>
  <rect x="456" y="160" width="14" height="150" fill="#C4B299" stroke="#252724" stroke-width="1.5"/>
  <!-- Shed Roof -->
  <polygon points="56,120 494,158 494,172 56,134" fill="#3C4640" stroke="#252724" stroke-width="1.5"/>
  <!-- Clerestory glazing band -->
  <rect x="80" y="136" width="14" height="40" fill="#77B1CA" stroke="#263D32" stroke-width="1.2"/>
  <!-- Interior partitions & zones -->
  <rect x="285" y="200" width="10" height="110" fill="#8C857B"/>
  <text x="185" y="265" text-anchor="middle" font-family="Georgia, serif" font-size="13" font-weight="700" fill="#263D32">LIVING / WORK</text>
  <text x="185" y="283" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" fill="#555A52">3.8 m CLEAR HEIGHT</text>
  <text x="375" y="265" text-anchor="middle" font-family="Georgia, serif" font-size="13" font-weight="700" fill="#263D32">WET CORE &amp; SLEEP</text>
  <!-- Height Dimension -->
  <line x1="42" y1="126" x2="42" y2="340" stroke="#252724" stroke-width="1.2"/>
  <text x="36" y="235" text-anchor="middle" transform="rotate(-90 36 235)" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#252724">${bH.toFixed(2)} m</text>

  <!-- Divider -->
  <line x1="560" y1="20" x2="560" y2="${height - 20}" stroke="#E6E2D9" stroke-width="1.5"/>

  <!-- Right: Roof Plan -->
  <text x="585" y="30" font-family="Georgia, serif" font-size="17" font-weight="700" fill="#263D32">ROOF PLAN · 10° SHED DRAINAGE</text>
  <text x="585" y="48" font-family="Arial, sans-serif" font-size="11" fill="#686C65">STANDING-SEAM ZINC · ${overhang.toFixed(2)} m PERIMETER OVERHANG · RAINWATER GUTTER</text>

  <rect x="630" y="95" width="420" height="220" fill="#E3E6E3" stroke="#263D32" stroke-width="2"/>
  <rect x="655" y="118" width="370" height="174" fill="none" stroke="#777A73" stroke-width="1.2" stroke-dasharray="6 4"/>
  <!-- Standing seam lines -->
  <line x1="700" y1="95" x2="700" y2="315" stroke="#9AA39C" stroke-width="1"/>
  <line x1="770" y1="95" x2="770" y2="315" stroke="#9AA39C" stroke-width="1"/>
  <line x1="840" y1="95" x2="840" y2="315" stroke="#9AA39C" stroke-width="1"/>
  <line x1="910" y1="95" x2="910" y2="315" stroke="#9AA39C" stroke-width="1"/>
  <line x1="980" y1="95" x2="980" y2="315" stroke="#9AA39C" stroke-width="1"/>
  <!-- Slope arrow -->
  <line x1="740" y1="205" x2="940" y2="205" stroke="#263D32" stroke-width="2.5"/>
  <polygon points="940,205 925,198 925,212" fill="#263D32"/>
  <text x="840" y="192" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#263D32">10° SHED FALL → GUTTER</text>
  <rect x="1042" y="95" width="8" height="220" fill="#2F6F8F"/>
  <text x="840" y="348" text-anchor="middle" font-family="Arial, sans-serif" font-size="11" fill="#555A52">OVERALL ROOF SPAN: ${(bW + overhang * 2).toFixed(2)} m × ${(spec.footprint.widthM + overhang * 2).toFixed(2)} m</text>
</svg>`;
}

/**
 * Board 03: Passive Environmental Diagram + Exploded Axonometric.
 */
export function renderEnvironmentalAndExplodedSvg(
  spec: AiArchitecturalSpec,
  env: EnvironmentalEvaluation,
  structural: StructuralFeasibilityReport,
  width = 1380,
  height = 820,
): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#FFFFFF"/>
  <rect x="0" y="0" width="${width}" height="${height}" fill="none" stroke="#D6D1C7" stroke-width="1.5"/>

  <!-- Left Half: Passive Environmental Strategy -->
  <text x="24" y="34" font-family="Georgia, serif" font-size="18" font-weight="700" fill="#263D32">PASSIVE ENVIRONMENTAL STRATEGY DIAGRAM</text>
  <text x="24" y="54" font-family="Arial, sans-serif" font-size="12" fill="#8C5319">RULE-BASED CONCEPTUAL ASSESSMENT (NO SIMULATED kWh/m²)</text>

  <!-- Section box -->
  <line x1="40" y1="540" x2="640" y2="540" stroke="#5C4D3C" stroke-width="2.5"/>
  <rect x="120" y="250" width="400" height="270" fill="#F8F6F0" stroke="#263D32" stroke-width="2"/>
  <polygon points="90,238 550,284 550,300 90,254" fill="#3C4640" stroke="#252724" stroke-width="1.5"/>
  <!-- Summer Sun -->
  <circle cx="88" cy="112" r="22" fill="#D9822B"/>
  <line x1="104" y1="130" x2="132" y2="238" stroke="#D9822B" stroke-width="2" stroke-dasharray="5 4"/>
  <text x="120" y="114" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#9A5E18">SUMMER HIGH SUN (~68°) BLOCKED BY 0.6 m OVERHANG</text>
  <!-- Winter Sun -->
  <line x1="56" y1="420" x2="290" y2="515" stroke="#E0A12E" stroke-width="2.2"/>
  <text x="52" y="405" font-family="Arial, sans-serif" font-size="11" font-weight="700" fill="#9A5E18">WINTER LOW SUN PASSIVE GAIN</text>
  <!-- Stack Ventilation -->
  <path d="M 555 460 Q 340 450 260 360 T 145 270" fill="none" stroke="#2F6F8F" stroke-width="3" stroke-dasharray="7 4"/>
  <polygon points="145,270 156,276 149,284" fill="#2F6F8F"/>
  <text x="275" y="340" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#2F6F8F">CROSS-VENTILATION &amp; CLERESTORY STACK EXHAUST</text>
  <!-- Rainwater Cistern -->
  <rect x="550" y="300" width="12" height="240" fill="#2F6F8F"/>
  <rect x="572" y="475" width="54" height="65" rx="6" fill="#B5D4E3" stroke="#2F6F8F" stroke-width="2"/>
  <text x="599" y="512" text-anchor="middle" font-family="Arial, sans-serif" font-size="10" font-weight="700" fill="#1F4A61">RAIN</text>
  <text x="24" y="595" font-family="Georgia, serif" font-size="14" font-weight="700" fill="#263D32">EVALUATION SUMMARY (${env.evidenceType.toUpperCase()})</text>
  <text x="24" y="618" font-family="Arial, sans-serif" font-size="12" fill="#252724">• Daylight &amp; Shading Score: ${env.daylightAndShadingScore}/10 | Cross-Ventilation: ${env.crossVentilationScore}/10</text>
  <text x="24" y="640" font-family="Arial, sans-serif" font-size="12" fill="#252724">• Climate Basis: ${esc(env.climateScenario.slice(0, 74))}</text>
  <text x="24" y="662" font-family="Arial, sans-serif" font-size="12" fill="#252724">• Envelope: Vapor-open wood-fiber bio-insulation + reversible rainscreen</text>

  <!-- Center Divider -->
  <line x1="680" y1="24" x2="680" y2="${height - 24}" stroke="#E6E2D9" stroke-width="1.5"/>

  <!-- Right Half: Exploded Structural Axonometric -->
  <text x="705" y="34" font-family="Georgia, serif" font-size="18" font-weight="700" fill="#263D32">EXPLODED STRUCTURAL AXONOMETRIC (DEMOUNTABLE CLT)</text>
  <text x="705" y="54" font-family="Arial, sans-serif" font-size="12" fill="#686C65">1.2 m MODULAR GRID · REVERSIBLE DRY CONNECTIONS · ZERO CONCRETE</text>

  <!-- Layer 1: Zinc Roof -->
  <polygon points="840,145 1030,90 1200,155 1010,210" fill="#3C4640" stroke="#252724" stroke-width="1.8"/>
  <text x="1220" y="155" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#263D32">01 · ZINC ROOF CASSETTE</text>
  <text x="1220" y="172" font-family="Arial, sans-serif" font-size="11" fill="#5A5E57">240 mm pre-insulated deck</text>

  <!-- Layer 2: Cladding & Louvers -->
  <polygon points="850,275 1030,225 1190,285 1010,335" fill="none" stroke="#8C6D46" stroke-width="2" stroke-dasharray="6 4"/>
  <text x="1220" y="280" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#263D32">02 · LARCH RAINSCREEN</text>
  <text x="1220" y="297" font-family="Arial, sans-serif" font-size="11" fill="#5A5E57">Clip-mounted ventilated facade</text>

  <!-- Layer 3: CLT Wall Chassis -->
  <polygon points="855,390 1030,340 1030,445 855,495" fill="#D8C8B0" stroke="#263D32" stroke-width="1.8"/>
  <polygon points="1030,340 1185,400 1185,505 1030,445" fill="#C4B299" stroke="#263D32" stroke-width="1.8"/>
  <text x="1220" y="420" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#263D32">03 · CLT WALL CHASSIS</text>
  <text x="1220" y="437" font-family="Arial, sans-serif" font-size="11" fill="#5A5E57">${(spec.footprint.wallThicknessM * 1000).toFixed(0)} mm modular panels</text>

  <!-- Layer 4: Screw-Pile Foundation -->
  <polygon points="855,585 1030,535 1185,595 1010,645" fill="#9E978B" stroke="#252724" stroke-width="1.8"/>
  <line x1="875" y1="600" x2="875" y2="655" stroke="#4D4A44" stroke-width="4"/>
  <line x1="1010" y1="645" x2="1010" y2="700" stroke="#4D4A44" stroke-width="4"/>
  <line x1="1165" y1="605" x2="1165" y2="660" stroke="#4D4A44" stroke-width="4"/>
  <text x="1220" y="595" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#263D32">04 · HELICAL SCREW-PILES</text>
  <text x="1220" y="612" font-family="Arial, sans-serif" font-size="11" fill="#5A5E57">300 mm above grade, zero slab</text>

  <text x="705" y="750" font-family="Arial, sans-serif" font-size="11" fill="#686C65">${esc(structural.disclaimer.slice(0, 118))}</text>
</svg>`;
}

/**
 * Board 04: Wall Section Detail (Roof-Wall, Window-Wall, Foundation-Wall Junctions) + Construction Sequence.
 */
export function renderWallSectionAndSequenceSvg(
  spec: AiArchitecturalSpec,
  width = 1380,
  height = 1490,
): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="100%" height="100%" fill="#FFFFFF"/>
  <rect x="0" y="0" width="${width}" height="${height}" fill="none" stroke="#D6D1C7" stroke-width="1.5"/>

  <text x="24" y="38" font-family="Georgia, serif" font-size="20" font-weight="700" fill="#263D32">TYPICAL WALL SECTION &amp; ENVELOPE JUNCTIONS · CONCEPTUAL DETAIL (1:10)</text>
  <text x="24" y="60" font-family="Arial, sans-serif" font-size="12" fill="#8C5319">CONCEPTUAL ARCHITECTURAL ASSEMBLY — FINAL STRUCTURAL/THERMAL SIGN-OFF BY LICENSED ENGINEER</text>

  <!-- Roof-Wall Junction (Top) -->
  <polygon points="80,145 430,185 430,235 80,195" fill="#3C4640" stroke="#252724" stroke-width="2"/>
  <rect x="220" y="212" width="32" height="270" fill="#C4B299" stroke="#252724" stroke-width="1.8"/>
  <rect x="184" y="212" width="36" height="270" fill="#E3D5B8" stroke="#777A73" stroke-width="1.2"/>
  <rect x="168" y="212" width="16" height="270" fill="#FFFFFF" stroke="#9C978B" stroke-width="1.2" stroke-dasharray="4 3"/>
  <rect x="152" y="212" width="16" height="270" fill="#8C6D46" stroke="#252724" stroke-width="1.5"/>
  <line x1="252" y1="190" x2="445" y2="190" stroke="#263D32" stroke-width="1.2" stroke-dasharray="3 2"/>
  <text x="455" y="185" font-family="Georgia, serif" font-size="15" font-weight="700" fill="#263D32">1 · ROOF–WALL JUNCTION</text>
  <text x="455" y="208" font-family="Arial, sans-serif" font-size="12" fill="#252724">• Standing-seam zinc over ventilated batten cavity</text>
  <text x="455" y="228" font-family="Arial, sans-serif" font-size="12" fill="#252724">• Continuous wood-fiber insulation prevents ridge thermal bridge</text>
  <text x="455" y="248" font-family="Arial, sans-serif" font-size="12" fill="#252724">• Concealed stainless steel bracket anchors roof cassette to CLT</text>

  <!-- Window-Wall Junction (Middle) -->
  <rect x="176" y="482" width="54" height="260" fill="#77B1CA" fill-opacity="0.45" stroke="#263D32" stroke-width="2.2"/>
  <rect x="166" y="482" width="74" height="14" fill="#263D32"/>
  <rect x="166" y="728" width="74" height="14" fill="#263D32"/>
  <line x1="240" y1="540" x2="445" y2="540" stroke="#263D32" stroke-width="1.2" stroke-dasharray="3 2"/>
  <text x="455" y="535" font-family="Georgia, serif" font-size="15" font-weight="700" fill="#263D32">2 · WINDOW–WALL JUNCTION</text>
  <text x="455" y="558" font-family="Arial, sans-serif" font-size="12" fill="#252724">• Triple-glazed low-E unit in thermally broken aluminum frame</text>
  <text x="455" y="578" font-family="Arial, sans-serif" font-size="12" fill="#252724">• EPDM sill flashing + exterior timber louver bracket</text>
  <text x="455" y="598" font-family="Arial, sans-serif" font-size="12" fill="#252724">• Continuous perimeter airtightness tape at reveal</text>

  <!-- Wall Assembly Callouts -->
  <rect x="455" y="655" width="305" height="150" rx="6" fill="#F8F6F0" stroke="#D6D1C7" stroke-width="1.2"/>
  <text x="470" y="684" font-family="Georgia, serif" font-size="14" font-weight="700" fill="#263D32">WALL BUILDUP (${(spec.footprint.wallThicknessM * 1000).toFixed(0)} mm CONCEPTUAL)</text>
  <text x="470" y="710" font-family="Arial, sans-serif" font-size="12" fill="#252724">• 20 mm Larch Rainscreen</text>
  <text x="470" y="732" font-family="Arial, sans-serif" font-size="12" fill="#252724">• 30 mm Drained Ventilation Cavity</text>
  <text x="470" y="754" font-family="Arial, sans-serif" font-size="12" fill="#252724">• Vapor-open Membrane + 120 mm Wood-Fiber</text>
  <text x="470" y="776" font-family="Arial, sans-serif" font-size="12" fill="#252724">• 80 mm Structural CLT + Steel Connectors</text>

  <!-- Foundation-Wall Junction (Bottom) -->
  <rect x="152" y="742" width="16" height="330" fill="#8C6D46" stroke="#252724" stroke-width="1.5"/>
  <rect x="168" y="742" width="16" height="330" fill="#FFFFFF" stroke="#9C978B" stroke-width="1.2" stroke-dasharray="4 3"/>
  <rect x="184" y="742" width="36" height="330" fill="#E3D5B8" stroke="#777A73" stroke-width="1.2"/>
  <rect x="220" y="742" width="32" height="330" fill="#C4B299" stroke="#252724" stroke-width="1.8"/>
  <rect x="152" y="1072" width="260" height="36" fill="#D8C8B0" stroke="#252724" stroke-width="1.8"/>
  <rect x="195" y="1108" width="34" height="145" fill="#6D6A63"/>
  <line x1="70" y1="1195" x2="420" y2="1195" stroke="#5C4D3C" stroke-width="3"/>
  <line x1="252" y1="1085" x2="445" y2="1085" stroke="#263D32" stroke-width="1.2" stroke-dasharray="3 2"/>
  <text x="455" y="1075" font-family="Georgia, serif" font-size="15" font-weight="700" fill="#263D32">3 · FOUNDATION–WALL JUNCTION</text>
  <text x="455" y="1098" font-family="Arial, sans-serif" font-size="12" fill="#252724">• Helical steel screw-pile + glulam perimeter grade beam</text>
  <text x="455" y="1118" font-family="Arial, sans-serif" font-size="12" fill="#252724">• 300 mm ventilated underfloor clearance prevents rising damp</text>
  <text x="455" y="1138" font-family="Arial, sans-serif" font-size="12" fill="#252724">• Reversible bolted base shoe allows future relocation</text>

  <!-- Right Side: 4-Step Modular Construction Sequence -->
  <line x1="785" y1="84" x2="785" y2="${height - 24}" stroke="#E6E2D9" stroke-width="1.5"/>
  <text x="810" y="108" font-family="Georgia, serif" font-size="18" font-weight="700" fill="#263D32">MODULAR INFILL CONSTRUCTION SEQUENCE</text>

  <g transform="translate(810, 145)">
    <rect x="0" y="0" width="540" height="250" rx="6" fill="#F8F6F0" stroke="#D6D1C7" stroke-width="1.2"/>
    <text x="20" y="38" font-family="Georgia, serif" font-size="15" font-weight="700" fill="#263D32">STAGE 01 · ZERO-CONCRETE FOUNDATION (DAY 1)</text>
    <text x="20" y="72" font-family="Arial, sans-serif" font-size="13" fill="#252724">Install helical steel screw-piles with hand-portable torque head;</text>
    <text x="20" y="96" font-family="Arial, sans-serif" font-size="13" fill="#252724">bolt glulam perimeter grade beams 300 mm above finished grade.</text>
    <line x1="20" y1="185" x2="260" y2="185" stroke="#5C4D3C" stroke-width="2.5"/>
    <rect x="65" y="168" width="12" height="50" fill="#6D6A63"/>
    <rect x="195" y="168" width="12" height="50" fill="#6D6A63"/>
    <rect x="55" y="156" width="165" height="12" fill="#D8C8B0" stroke="#252724"/>
  </g>

  <g transform="translate(810, 425)">
    <rect x="0" y="0" width="540" height="250" rx="6" fill="#F8F6F0" stroke="#D6D1C7" stroke-width="1.2"/>
    <text x="20" y="38" font-family="Georgia, serif" font-size="15" font-weight="700" fill="#263D32">STAGE 02 · INSULATED FLOOR &amp; WET CORE (DAY 2)</text>
    <text x="20" y="72" font-family="Arial, sans-serif" font-size="13" fill="#252724">Lock pre-insulated CLT floor cassettes and drop-in manifolded</text>
    <text x="20" y="96" font-family="Arial, sans-serif" font-size="13" fill="#252724">galley/bathroom wet core for rapid plug-and-play services.</text>
    <rect x="55" y="145" width="165" height="45" fill="#C4B299" stroke="#252724"/>
    <rect x="155" y="125" width="55" height="40" fill="#2F6F8F" fill-opacity="0.35" stroke="#263D32"/>
  </g>

  <g transform="translate(810, 705)">
    <rect x="0" y="0" width="540" height="250" rx="6" fill="#F8F6F0" stroke="#D6D1C7" stroke-width="1.2"/>
    <text x="20" y="38" font-family="Georgia, serif" font-size="15" font-weight="700" fill="#263D32">STAGE 03 · CLT WALL CASSETTES &amp; GLAZING (DAYS 3–4)</text>
    <text x="20" y="72" font-family="Arial, sans-serif" font-size="13" fill="#252724">Erect 1.2 m modular CLT wall panels using reversible concealed</text>
    <text x="20" y="96" font-family="Arial, sans-serif" font-size="13" fill="#252724">steel connectors; tape airtightness seams and seat windows.</text>
    <rect x="65" y="125" width="150" height="80" fill="#D8C8B0" stroke="#263D32" stroke-width="1.5"/>
    <rect x="95" y="145" width="55" height="40" fill="#77B1CA" stroke="#263D32"/>
  </g>

  <g transform="translate(810, 985)">
    <rect x="0" y="0" width="540" height="250" rx="6" fill="#F8F6F0" stroke="#D6D1C7" stroke-width="1.2"/>
    <text x="20" y="38" font-family="Georgia, serif" font-size="15" font-weight="700" fill="#263D32">STAGE 04 · ZINC ROOF &amp; RAINSCREEN (DAY 5)</text>
    <text x="20" y="72" font-family="Arial, sans-serif" font-size="13" fill="#252724">Fix 10° shed roof cassettes, standing-seam zinc, rainwater gutter,</text>
    <text x="20" y="96" font-family="Arial, sans-serif" font-size="13" fill="#252724">clip-on larch rainscreen, and external timber deck.</text>
    <polygon points="55,140 225,155 225,165 55,150" fill="#3C4640" stroke="#252724"/>
    <rect x="65" y="152" width="150" height="65" fill="#8C6D46" stroke="#263D32"/>
  </g>
</svg>`;
}
