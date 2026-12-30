/** The parts of a CV its reader can leave out, on the page and in the PDF. */
export const SECTIONS = [
  ['about', 'About'],
  ['pictures', 'Pictures'],
  ['profile', 'Profile'],
  ['experience', 'Experience'],
  ['activity', 'Activity'],
  ['work', 'Work on QDN'],
  ['connections', 'Connections'],
  ['links', 'Links'],
  ['skills', 'Skills'],
  ['groups', 'Groups'],
] as const;

export type SectionId = (typeof SECTIONS)[number][0];
