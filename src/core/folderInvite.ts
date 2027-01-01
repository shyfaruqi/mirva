// A picker handle only identifies a local directory. Never forward a device path or budget.
export function folderInvitation(input: string) {
  const link = input.trim();
  if (!/^https:\/\/[^\s\\]+$/i.test(link)) return '';
  try {
    const u = new URL(link);
    if (!u.hostname || u.username || u.password || (u.pathname === '/' && !u.search && !u.hash)) return '';
  } catch {
    return '';
  }
  return (
    'Join my household budget in Mirva.\n\n' +
    link +
    '\n\nOpen the link and make the folder available on your device. In Mirva, open Share plan, choose the same folder and select Join household.'
  );
}
