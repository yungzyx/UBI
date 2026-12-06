import { writeFileSync } from "node:fs";
import { generarFactoresMd } from "@/lib/factores-md";

// `bun scripts/factores-md.ts` regenera docs/FACTORES.md desde el catálogo (src/lib/factores.ts).
// Sin bun: `ACTUALIZAR_DOCS=1 npx vitest run tests/factores-doc.test.ts` hace lo mismo.
writeFileSync("docs/FACTORES.md", generarFactoresMd());
console.log("docs/FACTORES.md actualizado");
