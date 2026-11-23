const { MysqlStore } = require('../mysql-store');
const auth = require('../associados-auth');
const registration = require('../associados-registration');

const videos = [];
MysqlStore.prototype.initialize = async function initialize() {};
MysqlStore.prototype.list = async function list(collection) {
  return collection === 'videos' ? videos : [];
};
MysqlStore.prototype.create = async function create(collection, record) {
  const created = { ...record, id: 'test-video' };
  videos.push(created);
  return created;
};
auth.authenticateAssociado = async (pool, username, password) => (
  ['test', 'admin'].includes(username) && password === 'test'
    ? { username, memberId: username === 'admin' ? 1 : 2, role: username === 'admin' ? 'admin' : 'member' }
    : username === 'shared' && ['first', 'second'].includes(password)
      ? { username, memberId: password === 'first' ? 3 : 4, role: 'member' } : null
);
registration.createAssociado = async () => {};
