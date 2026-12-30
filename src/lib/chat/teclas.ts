// Qué hace Enter en la caja del chat (función pura, probada en pruebas/chat).
// Con mouse y teclado, Enter envía y Shift+Enter hace un salto de línea. En
// pantallas táctiles (pointer: coarse) Enter siempre hace salto de línea y se
// envía con el botón. Mientras se compone con un IME (por ejemplo, para
// escribir con acentos o en otros alfabetos), Enter confirma la palabra: no envía.

export type EntradaTecla = {
  shiftKey: boolean;
  isComposing: boolean;
  tactil: boolean;
};

export const enterEnvia = ({ shiftKey, isComposing, tactil }: EntradaTecla): boolean =>
  !shiftKey && !isComposing && !tactil;
