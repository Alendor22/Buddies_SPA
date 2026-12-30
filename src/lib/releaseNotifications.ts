import { prisma } from '@/lib/db';
import { iosRelease, restricted } from '@/lib/release';

// The shared notification table also contains community chat previews.
// Apply the same scope before pagination, counting and marking items read.
export async function releaseNotifications(userId: string) {
  if (!iosRelease) return {};
  const direct = await prisma.conversation.findMany({
    where: { kind: 'DIRECT', members: { some: { userId } } },
    select: { id: true }
  });
  return {
    NOT: [
      ...restricted.map(path => ({ href: { startsWith: path } })),
      { routeKey: { startsWith: 'lost-dog-recognition' } }
    ],
    OR: [
      { NOT: { href: { startsWith: '/dashboard/messages?conversation=' } } },
      { href: { in: direct.map(chat => '/dashboard/messages?conversation=' + encodeURIComponent(chat.id)) } }
    ]
  };
}
