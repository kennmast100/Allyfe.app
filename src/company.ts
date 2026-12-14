/** The registered company behind Allyfe (CAC certificate, 14 Dec 2026). Shown wherever users see who they deal with. */
export const COMPANY = {
  name: 'Allyfe Limited',
  rc: '10069703',
} as const;
export const COMPANY_LINE = `${COMPANY.name} · RC ${COMPANY.rc}`;
