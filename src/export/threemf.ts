import { strToU8, zipSync } from "fflate";

type Mesh = { name: string; vertices: number[]; triangles: number[] };

const esc = (s: string) => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);

// Minimal 3MF (core spec): one object per part, all placed on the build plate, units mm.
export function to3MF(meshes: Mesh[]): Uint8Array {
  const objects = meshes
    .map((m, i) => {
      const v: string[] = [];
      for (let j = 0; j < m.vertices.length; j += 3) v.push(`<vertex x="${m.vertices[j]}" y="${m.vertices[j + 1]}" z="${m.vertices[j + 2]}"/>`);
      const t: string[] = [];
      for (let j = 0; j < m.triangles.length; j += 3) t.push(`<triangle v1="${m.triangles[j]}" v2="${m.triangles[j + 1]}" v3="${m.triangles[j + 2]}"/>`);
      return `<object id="${i + 1}" name="${esc(m.name)}" type="model"><mesh><vertices>${v.join("")}</vertices><triangles>${t.join("")}</triangles></mesh></object>`;
    })
    .join("");
  const items = meshes.map((_, i) => `<item objectid="${i + 1}"/>`).join("");
  const model = `<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${objects}</resources><build>${items}</build></model>`;
  return zipSync({
    "[Content_Types].xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>`,
    ),
    "_rels/.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`,
    ),
    "3D/3dmodel.model": strToU8(model),
  });
}
