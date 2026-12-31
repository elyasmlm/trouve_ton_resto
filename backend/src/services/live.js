// Mises à jour en direct des groupes (Server-Sent Events). Les connexions sont gardées en mémoire :
// avec plusieurs processus, il faudrait relayer les événements entre eux (Redis, par exemple).
const rooms = new Map(); // groupe -> Set de { user, res }
const MAX_PER_USER = 5;

// Retire la connexion avant de la fermer : rien ne doit plus y être écrit ensuite
function drop(key, client) {
  const room = rooms.get(key);
  room?.delete(client);
  if (room && !room.size) rooms.delete(key);
  clearInterval(client.beat);
  if (!client.res.writableEnded) client.res.end();
}

function join(groupId, userId, res) {
  const key = String(groupId);
  const user = String(userId);
  const mine = [...(rooms.get(key) || [])].filter((c) => c.user === user);
  if (mine.length >= MAX_PER_USER) drop(key, mine[0]); // la plus ancienne laisse sa place
  const client = { user, res, beat: null };
  rooms.set(key, (rooms.get(key) || new Set()).add(client));
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write('retry: 3000\n\n');
  client.beat = setInterval(() => res.write(': ping\n\n'), 25_000); // garde la connexion ouverte à travers les proxys
  res.on('close', () => drop(key, client));
}

function send(groupId, event, data = {}) {
  for (const { res } of rooms.get(String(groupId)) || []) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

/** Coupe les connexions d'une personne qui n'est plus du groupe, ou de tout le monde si le groupe disparaît. */
function kick(groupId, userId) {
  for (const c of [...(rooms.get(String(groupId)) || [])]) {
    if (userId && c.user !== String(userId)) continue;
    c.res.write('event: gone\ndata: {}\n\n');
    drop(String(groupId), c);
  }
}

/** Session fermée partout : les connexions déjà ouvertes tombent aussi. Le navigateur se reconnecte seul si sa session est encore bonne. */
function disconnect(userId) {
  for (const [key, room] of [...rooms]) for (const c of [...room]) if (c.user === String(userId)) drop(key, c);
}

const isWatching = (groupId, userId) => [...(rooms.get(String(groupId)) || [])].some((c) => c.user === String(userId));

module.exports = { join, send, kick, disconnect, isWatching };
