import {
  normalizeSiteAnnouncement,
  sortAnnouncementsByPriority,
} from './announcements';
import { needsBuyerIdentityCard } from './buyerIdentity';
import type { User } from './types';

describe('announcements normalize/sort', () => {
  it('normaliza id/title/body/kind/priority', () => {
    expect(
      normalizeSiteAnnouncement({
        id: ' a1 ',
        kind: 'warning',
        title: 'Mant.',
        message: 'Hoy 22:00',
        priority: '3',
      }),
    ).toEqual({
      id: 'a1',
      kind: 'WARNING',
      title: 'Mant.',
      body: 'Hoy 22:00',
      priority: 3,
      startsAt: null,
      endsAt: null,
    });
  });

  it('rechaza ítems sin id', () => {
    expect(normalizeSiteAnnouncement({ title: 'x' })).toBeNull();
  });

  it('ordena ALERT > WARNING > NEWS y priority desc', () => {
    const sorted = sortAnnouncementsByPriority([
      { id: 'n', kind: 'NEWS', title: 'n', body: '', priority: 10 },
      { id: 'a2', kind: 'ALERT', title: 'a2', body: '', priority: 1 },
      { id: 'a1', kind: 'ALERT', title: 'a1', body: '', priority: 5 },
      { id: 'w', kind: 'WARNING', title: 'w', body: '', priority: 0 },
    ]);
    expect(sorted.map((x) => x.id)).toEqual(['a1', 'a2', 'w', 'n']);
  });
});

describe('needsBuyerIdentityCard', () => {
  const base = (partial: Partial<User>): User =>
    ({
      id: 'u1',
      email: 'a@b.c',
      name: 'A',
      role: 'BUYER',
      emailVerified: true,
      isOAuthOnly: false,
      isActive: true,
      ...partial,
    }) as User;

  it('exige CI a buyers sin carnet', () => {
    expect(needsBuyerIdentityCard(null)).toBe(false);
    expect(needsBuyerIdentityCard(base({ identityCard: null }))).toBe(true);
    expect(needsBuyerIdentityCard(base({ identityCard: '' }))).toBe(true);
    expect(needsBuyerIdentityCard(base({ identityCard: '85010112345' }))).toBe(false);
  });

  it('no aplica a roles no BUYER', () => {
    expect(needsBuyerIdentityCard(base({ role: 'ADMIN', identityCard: null }))).toBe(false);
    expect(needsBuyerIdentityCard(base({ role: 'SELLER', identityCard: undefined }))).toBe(false);
  });
});
