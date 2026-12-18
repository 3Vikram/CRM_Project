const { createServer } = require('node:http')

const port = Number(process.env.PORT) || 4003

const server = createServer((request, response) => {
  if (request.method === 'GET' && request.url === '/health') {
    response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' })
    response.end(JSON.stringify({ status: 'ok', module: 'accounts' }))
    return
  }

  response.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify({ error: 'Route not found' }))
})

server.listen(port, '127.0.0.1', () => {
  console.log(`Accounts backend listening on http://127.0.0.1:${port}`)
})
