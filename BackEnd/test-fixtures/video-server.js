const { MysqlStore } = require('../mysql-store');
const auth = require('../associados-auth');
const registration = require('../associados-registration');

const videos = [];
if (process.env.UCA_TEST_VIDEO_URL) {
  videos.push({
    id: 'snapshot-test', title: 'Vídeo sintético de teste',
    url: process.env.UCA_TEST_VIDEO_URL, description: '', createdAt: '2026-01-01T00:00:00.000Z'
  });
}
MysqlStore.prototype.initialize = async function initialize() {};
MysqlStore.prototype.list = async function list(collection) {
  return collection === 'videos' ? videos : [];
};
MysqlStore.prototype.create = async function create(collection, record) {
  const created = { ...record, id: 'test-video' };
  videos.push(created);
  return created;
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
