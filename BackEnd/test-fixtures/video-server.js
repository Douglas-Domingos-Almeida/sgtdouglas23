const { MysqlStore } = require('../mysql-store');
const auth = require('../associados-auth');
const registration = require('../associados-registration');

const videos = [];
const photos = [];
let photoSequence = 0;
if (process.env.UCA_TEST_VIDEO_URL) {
  videos.push({
    id: 'snapshot-test', title: 'Vídeo sintético de teste',
    url: process.env.UCA_TEST_VIDEO_URL, description: '', createdAt: '2026-01-01T00:00:00.000Z'
  });
}
MysqlStore.prototype.initialize = async function initialize() {};
MysqlStore.prototype.list = async function list(collection) {
  return collection === 'videos' ? videos : collection === 'fotos' ? photos : [];
};
MysqlStore.prototype.create = async function create(collection, record) {
  const created = { ...record, id: `${collection}-${collection === 'fotos' ? photoSequence++ : videos.length}` };
  (collection === 'fotos' ? photos : videos).push(created);
  return created;
};
MysqlStore.prototype.get = async function get(collection, id) {
  return collection === 'fotos' ? photos.find((photo) => photo.id === id) || null : null;
};
MysqlStore.prototype.update = async function update(collection, id, record) {
  if (collection !== 'fotos') return null;
  const index = photos.findIndex((photo) => photo.id === id);
  if (index < 0) return null;
  photos[index] = { ...record, id };
  return photos[index];
};
MysqlStore.prototype.delete = async function remove(collection, id) {
  if (collection !== 'fotos') return false;
  const index = photos.findIndex((photo) => photo.id === id);
  if (index < 0) return false;
  photos.splice(index, 1);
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
