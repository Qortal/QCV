/** The blank Braille character looks like a space, so "Ada\u2800" passes for "Ada". */
const BRAILLE_BLANK = String.fromCharCode(0x2800);
const NOTE = 'written with a blank Braille character';

/** An account's name. One made to look like another's is crossed out, as in Q-Mintership. */
export function Name({ children: name }: { children: string }) {
  if (!name.includes(BRAILLE_BLANK)) return <>{name}</>;
  return (
    <s className="name-marked" title={`This name is ${NOTE}.`}>
      {name}
      <span className="visually-hidden"> ({NOTE})</span>
    </s>
  );
}
