const { MysqlStore } = require('../mysql-store');
const auth = require('../associados-auth');
const registration = require('../associados-registration');

const videos = [];
const photos = [];
const news = [];
let photoSequence = 0;
if (process.env.UCA_TEST_VIDEO_URL) {
  videos.push({
    id: 'snapshot-test', title: 'Vídeo sintético de teste',
    url: process.env.UCA_TEST_VIDEO_URL, description: '', createdAt: '2026-01-01T00:00:00.000Z'
  });
}
MysqlStore.prototype.initialize = async function initialize() {};
MysqlStore.prototype.list = async function list(collection) {
  return collection === 'videos' ? videos : collection === 'fotos' ? photos : collection === 'noticias' ? news : [];
};
MysqlStore.prototype.create = async function create(collection, record) {
  if (collection === 'noticias') {
    news.push({ ...record });
    return { ...record };
  }
  const created = { ...record, id: `${collection}-${collection === 'fotos' ? photoSequence++ : videos.length}` };
  (collection === 'fotos' ? photos : videos).push(created);
  return created;
};
MysqlStore.prototype.get = async function get(collection, id) {
  const items = collection === 'fotos' ? photos : collection === 'noticias' ? news : [];
  return items.find((item) => String(item.id) === String(id)) || null;
};
MysqlStore.prototype.update = async function update(collection, id, record) {
  const items = collection === 'fotos' ? photos : collection === 'noticias' ? news : [];
  const index = items.findIndex((item) => String(item.id) === String(id));
  if (index < 0) return null;
  items[index] = { ...record, id };
  return items[index];
};
MysqlStore.prototype.delete = async function remove(collection, id) {
  const items = collection === 'fotos' ? photos : collection === 'noticias' ? news : [];
  const index = items.findIndex((item) => String(item.id) === String(id));
  if (index < 0) return false;
  items.splice(index, 1);
  return true;
};
MysqlStore.prototype.createVideoUpload = async function createVideoUpload(record) {
  if (record.title === 'Falha sintética') throw new Error('Falha simulada no banco.');
  videos.push(record);
  return record;
};
auth.authenticateAssociado = async (pool, username, password) => (
  ['test', 'admin'].includes(username) && password === 'test'
    ? { username, memberId: username === 'admin' ? 1 : 2, role: username === 'admin' ? 'admin' : 'member' }
    : username === 'shared' && ['first', 'second'].includes(password)
      ? { username, memberId: password === 'first' ? 3 : 4, role: 'member' } : null
);
registration.createAssociado = async () => {};
