import { assessmentDisplayName } from "./mySpacePresentation.js";

// The code sits in its own badge. Never trim away a different number or level
// from a historical title: reviewers must still be able to see that difference.
export function assessmentLabel(definition) {
  const code = String(definition?.template_code || definition?.code || "").trim();
  const raw = String(definition?.title || "").trim();
  if (!code) return { code, title: raw || "—" };
  const prefix = /^(EPA|PBA)\s*[- ]?(\d+)?((?:-L\d)*)\b/i;
  const canonical = code.match(prefix);
  const supplied = raw.match(prefix);
  const mismatched = supplied && (
    !canonical || canonical[1].toUpperCase() !== supplied[1].toUpperCase() ||
    (supplied[2] && Number(canonical[2]) !== Number(supplied[2])) ||
    (supplied[3] && canonical[3].toUpperCase() !== supplied[3].toUpperCase())
  );
  if (raw && (!supplied || mismatched)) return { code, title: raw };
  return { code, title: assessmentDisplayName(code, raw) };
}
