const express = require('express');
const { createChatService } = require('./assistente-service');

function createChatRouter(options = {}) {
  const router = express.Router();
  const service = createChatService(options);
  router.all('/api/assistente/chat', (request, response, next) => {
    if (request.method !== 'POST') {
      response.setHeader('Allow', 'POST');
      response.status(405).json({ message: 'Método não permitido.' });
      return;
    }
    next();
  });
  router.post('/api/assistente/chat', express.json({ limit: '64kb' }), (request, response) => service({
    origin: request.headers.origin, address: request.socket.remoteAddress, body: request.body
  }, (status, body, headers) => {
    for (const [key, value] of Object.entries(headers || {})) response.setHeader(key, value);
    response.status(status).json(body);
  }));
  return router;
}

module.exports = { createChatRouter };
