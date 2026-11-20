/** rendr's messages put commands in backticks; show them as code. */
export function withCode(text: string) {
  return text.split("`").map((part, index) => (index % 2 ? <code key={index}>{part}</code> : part));
}
