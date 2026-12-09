/** One time zone on server and client, so hydration sees the same date. */
export const dutchDate = (iso: string) => new Date(iso)
  .toLocaleDateString('nl-BE', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Brussels' })
