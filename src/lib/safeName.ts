export function safeName(filename: string | null | undefined): string {
  const value = Array.from(String(filename ?? ""))
    .map((char) => {
      const code = char.charCodeAt(0);
      if (char === "/" || char === "\\" || code <= 0x1f || code === 0x7f) {
        return "_";
      }
      return char;
    })
    .join("")
    .trim()
    .slice(0, 200);

  if (value === "" || value === "." || value === "..") {
    return "attachment";
  }

  return value;
}
