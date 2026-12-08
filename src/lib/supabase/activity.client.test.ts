export {};

const rpcMock = jest.fn();

jest.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ rpc: rpcMock, auth: { onAuthStateChange: jest.fn() } }),
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon';
// Required (not imported) so the env above is set before client.ts loads.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { getActivityForDateRange, userTimeZone } = require('./client') as typeof import('./client');

describe('getActivityForDateRange', () => {
  beforeEach(() => rpcMock.mockReset());

  it("asks the database to bucket notes in the device's time zone", async () => {
    rpcMock.mockResolvedValueOnce({
      data: [{ day: '2026-12-01', notes_count: 2, streak_days: 1 }],
      error: null,
    });

    const rows = await getActivityForDateRange('2026-12-01', '2026-12-07');

    expect(rpcMock).toHaveBeenCalledWith('get_note_activity', {
      p_tz: userTimeZone(),
      p_start: '2026-12-01',
      p_end: '2026-12-07',
    });
    expect(rows).toEqual([{ date: '2026-12-01', notes_count: 2, streak_days: 1 }]);
  });

  it('falls back to UTC when the database rejects the zone name', async () => {
    jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
      timeZone: 'Mars/Olympus_Mons',
    } as Intl.ResolvedDateTimeFormatOptions);
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    rpcMock
      .mockResolvedValueOnce({ data: null, error: { code: '22023', message: 'time zone not recognized' } })
      .mockResolvedValueOnce({ data: [], error: null });

    await expect(getActivityForDateRange('2026-12-01', '2026-12-07')).resolves.toEqual([]);
    expect(rpcMock).toHaveBeenLastCalledWith('get_note_activity', expect.objectContaining({ p_tz: 'UTC' }));
    jest.restoreAllMocks();
  });

  it('throws other errors', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    rpcMock.mockResolvedValueOnce({ data: null, error: { code: '42501', message: 'denied' } });
    await expect(getActivityForDateRange('2026-12-01', '2026-12-07')).rejects.toMatchObject({ code: '42501' });
    jest.restoreAllMocks();
  });
});
