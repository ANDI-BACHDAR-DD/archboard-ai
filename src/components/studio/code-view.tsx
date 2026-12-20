"use client";

import { Highlight, type PrismTheme } from "prism-react-renderer";

/** Dark on purpose: code reads as a different kind of thing from the white interface around it. */
const theme: PrismTheme = {
  plain: { color: "#e7ecef", backgroundColor: "#17212b" },
  styles: [
    { types: ["comment", "prolog", "doctype", "cdata"], style: { color: "#8b99a5", fontStyle: "italic" } },
    { types: ["keyword", "operator", "atrule", "boolean", "important"], style: { color: "#7fd6b8" } },
    { types: ["string", "attr-value", "char", "template-string"], style: { color: "#ecc98a" } },
    { types: ["number", "constant", "symbol"], style: { color: "#f0a98a" } },
    { types: ["function", "class-name", "builtin", "tag"], style: { color: "#a6c8f7" } },
    { types: ["property", "attr-name", "variable"], style: { color: "#d9e2e8" } },
    { types: ["punctuation"], style: { color: "#a9b6c0" } },
  ],
};

export type CodeLanguage = "sql" | "typescript" | "yaml";

export function CodeView({ code, language, label }: { code: string; language: CodeLanguage; label: string }) {
  return (
    // Focusable so a keyboard user can scroll long lines sideways.
    <div tabIndex={0} role="region" aria-label={label} className="max-h-[56dvh] overflow-auto rounded-lg bg-ink">
      <Highlight theme={theme} code={code} language={language}>
        {({ tokens, getLineProps, getTokenProps }) => (
          <pre className="font-code min-w-max p-4 text-[13px] leading-6">
            {tokens.map((line, i) => (
              <div key={i} {...getLineProps({ line })}>
                {line.map((token, k) => <span key={k} {...getTokenProps({ token })} />)}
              </div>
            ))}
          </pre>
        )}
      </Highlight>
    </div>
  );
}
