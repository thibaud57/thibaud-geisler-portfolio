/** `undefined` quand le texte n'est pas du JSON : `JSON.parse` ne rend jamais `undefined`, le cas est donc sans ambiguïté. */
export const parseJsonOrUndefined = (text: string): unknown => {
  try {
    const parsed: unknown = JSON.parse(text)
    return parsed
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err
    return undefined
  }
}
