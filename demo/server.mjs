/** An API to try the app with. Matches demo/collection.json. Everything is kept in memory. */
import { randomUUID } from 'node:crypto';
import http from 'node:http';
import { pathToFileURL } from 'node:url';

export function createDemo() {
  const tokens = new Set();
  let users = [
    { id: 1, name: 'John Doe', email: 'john@example.com', role: 'admin', active: true },
    { id: 2, name: 'Jane Smith', email: 'jane@example.com', role: 'user', active: true },
    { id: 3, name: 'Bob Johnson', email: 'bob@example.com', role: 'user', active: false },
  ];
  const products = [
    { id: 1, name: 'Laptop', description: 'High-performance laptop', price: 999.99, category: 'electronics', stock: 50 },
    { id: 2, name: 'Smartphone', description: 'Latest smartphone model', price: 699.99, category: 'electronics', stock: 100 },
    { id: 3, name: 'Book', description: 'Programming guide', price: 29.99, category: 'books', stock: 200 },
  ];
  const nextId = (list) => Math.max(0, ...list.map((x) => x.id)) + 1;
  const missing = (data, fields) => fields.find((f) => data[f] === undefined);

  const routes = {
    'GET /api/health': () => [200, { status: 'healthy', timestamp: new Date().toISOString(), version: '1.0.0' }],
    'POST /api/auth/login': ({ data }) => {
      if (data.username !== 'admin' || data.password !== 'password123') return [401, { success: false, message: 'Invalid credentials' }];
      const token = randomUUID();
      tokens.add(token);
      return [200, { success: true, message: 'Login successful', token, user: { id: 1, username: 'admin', role: 'admin' } }];
    },
    'POST /api/auth/logout': ({ token }) => (tokens.delete(token), [200, { success: true, message: 'Logout successful' }]),
    'GET /api/users': ({ query }) => {
      const page = Number(query.get('page') ?? 1);
      const limit = Number(query.get('limit') ?? 10);
      const pages = Math.ceil(users.length / limit);
      return [200, { users: users.slice((page - 1) * limit, page * limit), pagination: { page, limit, total: users.length, pages } }];
    },
    'POST /api/users': ({ data }) => {
      const field = missing(data, ['name', 'email', 'role']);
      if (field) return [400, { success: false, message: `Missing required field: ${field}` }];
      if (users.some((u) => u.email === data.email)) return [409, { success: false, message: 'Email already exists' }];
      const user = { id: nextId(users), name: data.name, email: data.email, role: data.role, active: data.active ?? true };
      users.push(user);
      return [201, { success: true, message: 'User created successfully', user }];
    },
    'PUT /api/users/:id': ({ data, id }) => {
      const user = users.find((u) => u.id === id);
      if (!user) return [404, { success: false, message: 'User not found' }];
      for (const key of ['name', 'email', 'role', 'active']) user[key] = data[key] ?? user[key];
      return [200, { success: true, message: 'User updated successfully', user }];
    },
    'DELETE /api/users/:id': ({ id }) => {
      if (!users.some((u) => u.id === id)) return [404, { success: false, message: 'User not found' }];
      users = users.filter((u) => u.id !== id);
      return [200, { success: true, message: 'User deleted successfully' }];
    },
    'GET /api/products': ({ query }) => {
      const category = query.get('category');
      const sort = query.get('sort') ?? 'id';
      const found = products.filter((p) => !category || p.category === category);
      if (sort === 'price') found.sort((a, b) => a.price - b.price);
      if (sort === 'name') found.sort((a, b) => a.name.localeCompare(b.name));
      return [200, { products: found, filters: { category, sort }, total: found.length }];
    },
    'POST /api/products': ({ data }) => {
      const field = missing(data, ['name', 'description', 'price', 'category']);
      if (field) return [400, { success: false, message: `Missing required field: ${field}` }];
      const { name, description, category, stock = 0 } = data;
      const product = { id: nextId(products), name, description, price: Number(data.price), category, stock };
      products.push(product);
      return [201, { success: true, message: 'Product created successfully', product }];
    },
    'GET /api/system/info': () => [
      200,
      { system: { name: 'Demo API', version: '1.0.0' }, statistics: { users: users.length, products: products.length, tokens: tokens.size } },
    ],
  };
  const open = ['GET /api/health', 'POST /api/auth/login'];

  return http.createServer(async (req, res) => {
    const reply = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    const url = new URL(req.url, 'http://demo');
    const id = Number(url.pathname.match(/^\/api\/users\/(\d+)$/)?.[1]);
    const name = `${req.method} ${id ? '/api/users/:id' : url.pathname}`;
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    if (!routes[name]) return reply(404, { error: 'Not Found', message: 'The requested resource was not found' });
    const token = req.headers.authorization?.replace(/^Bearer /, '');
    if (!open.includes(name) && !tokens.has(token)) return reply(401, { error: 'Unauthorized', message: 'Valid token required' });
    let data = {};
    try {
      if (chunks.length) data = JSON.parse(Buffer.concat(chunks).toString('utf8')) ?? {};
    } catch {
      return reply(400, { error: 'Bad Request', message: 'The body is not JSON' });
    }
    reply(...routes[name]({ query: url.searchParams, data, token, id }));
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT ?? 5000);
  createDemo().listen(port, '127.0.0.1', () => {
    console.log(`Demo API at http://localhost:${port}. Log in as admin with password123.`);
  });
}
