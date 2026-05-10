const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { createClient } = require("redis");
const swaggerUi = require("swagger-ui-express");

const app = express();
app.use(express.json());

const PORT = Number(process.env.PORT || 3000);
const REDIS_URL = process.env.REDIS_URL;
const ACCESS_SECRET = process.env.ACCESS_SECRET || "access_secret";

const USERS_CACHE_TTL = 60;
const PRODUCTS_CACHE_TTL = 600;

const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "Practice 21 - Redis Cache API",
    version: "1.0.0"
  },
  servers: [{ url: "/" }],
  components: {
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT"
      }
    },
    schemas: {
      RegisterInput: {
        type: "object",
        required: ["username", "password"],
        properties: {
          username: { type: "string", example: "admin" },
          password: { type: "string", example: "admin123" },
          role: { type: "string", example: "admin" }
        }
      },
      LoginInput: {
        type: "object",
        required: ["username", "password"],
        properties: {
          username: { type: "string", example: "admin" },
          password: { type: "string", example: "admin123" }
        }
      },
      UpdateUserInput: {
        type: "object",
        properties: {
          username: { type: "string", example: "new_admin" },
          role: { type: "string", example: "seller" },
          blocked: { type: "boolean", example: false }
        }
      },
      ProductCreateInput: {
        type: "object",
        required: ["name", "price"],
        properties: {
          name: { type: "string", example: "Laptop" },
          price: { type: "number", example: 75000 },
          description: { type: "string", example: "Gaming laptop" }
        }
      },
      ProductUpdateInput: {
        type: "object",
        properties: {
          name: { type: "string", example: "Laptop Pro" },
          price: { type: "number", example: 80000 },
          description: { type: "string", example: "Updated model" }
        }
      }
    }
  },
  paths: {
    "/api/auth/register": {
      post: {
        summary: "Register user",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/RegisterInput" }
            }
          }
        },
        responses: { 201: { description: "Created" }, 409: { description: "Already exists" } }
      }
    },
    "/api/auth/login": {
      post: {
        summary: "Login user",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/LoginInput" }
            }
          }
        },
        responses: { 200: { description: "JWT token" }, 401: { description: "Invalid credentials" } }
      }
    },
    "/api/users": {
      get: {
        summary: "Get users list (cached)",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "OK" }, 403: { description: "Forbidden" } }
      }
    },
    "/api/users/{id}": {
      get: {
        summary: "Get user by id (cached)",
        security: [{ bearerAuth: [] }],
        parameters: [{ in: "path", name: "id", required: true, schema: { type: "string" } }],
        responses: { 200: { description: "OK" }, 404: { description: "Not found" } }
      },
      put: {
        summary: "Update user",
        security: [{ bearerAuth: [] }],
        parameters: [{ in: "path", name: "id", required: true, schema: { type: "string" } }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/UpdateUserInput" }
            }
          }
        },
        responses: { 200: { description: "Updated" }, 404: { description: "Not found" } }
      }
    },
    "/api/products": {
      get: {
        summary: "Get products list (cached)",
        security: [{ bearerAuth: [] }],
        responses: { 200: { description: "OK" } }
      },
      post: {
        summary: "Create product",
        security: [{ bearerAuth: [] }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ProductCreateInput" }
            }
          }
        },
        responses: { 201: { description: "Created" }, 400: { description: "Invalid payload" } }
      }
    },
    "/api/products/{id}": {
      get: {
        summary: "Get product by id (cached)",
        security: [{ bearerAuth: [] }],
        parameters: [{ in: "path", name: "id", required: true, schema: { type: "string" } }],
        responses: { 200: { description: "OK" }, 404: { description: "Not found" } }
      },
      patch: {
        summary: "Update product",
        security: [{ bearerAuth: [] }],
        parameters: [{ in: "path", name: "id", required: true, schema: { type: "string" } }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/ProductUpdateInput" }
            }
          }
        },
        responses: { 200: { description: "Updated" }, 404: { description: "Not found" } }
      },
      delete: {
        summary: "Delete product",
        security: [{ bearerAuth: [] }],
        parameters: [{ in: "path", name: "id", required: true, schema: { type: "string" } }],
        responses: { 200: { description: "Deleted" }, 404: { description: "Not found" } }
      }
    }
  }
};

const users = [];
const products = [];

let nextUserId = 1;
let nextProductId = 1;

const redisClient = createClient({ url: REDIS_URL });

function generateAccessToken(user) {
  return jwt.sign(
    { sub: user.id, username: user.username, role: user.role },
    ACCESS_SECRET,
    { expiresIn: "15m" }
  );
}

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || "";
  const [scheme, token] = header.split(" ");
  if (scheme !== "Bearer" || !token) {
    return res.status(401).json({ error: "Missing token" });
  }

  try {
    req.user = jwt.verify(token, ACCESS_SECRET);
    return next();
  } catch (_error) {
    return res.status(401).json({ error: "Invalid token" });
  }
}

function roleMiddleware(allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ error: "Forbidden" });
    }
    return next();
  };
}

function cacheMiddleware(keyBuilder, ttl) {
  return async (req, res, next) => {
    try {
      const key = keyBuilder(req);
      const cachedValue = await redisClient.get(key);
      if (cachedValue) {
        return res.json({ source: "cache", data: JSON.parse(cachedValue) });
      }
      req.cacheKey = key;
      req.cacheTTL = ttl;
      return next();
    } catch (_error) {
      return next();
    }
  };
}

async function saveToCache(key, value, ttl) {
  await redisClient.set(key, JSON.stringify(value), { EX: ttl });
}

async function invalidateUsersCache(userId) {
  await redisClient.del("users:all");
  if (userId) {
    await redisClient.del(`users:${userId}`);
  }
}

async function invalidateProductsCache(productId) {
  await redisClient.del("products:all");
  if (productId) {
    await redisClient.del(`products:${productId}`);
  }
}

app.post("/api/auth/register", async (req, res) => {
  const { username, password, role = "user" } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: "username and password are required" });
  }
  if (users.some((user) => user.username === username)) {
    return res.status(409).json({ error: "username already exists" });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = { id: String(nextUserId++), username, passwordHash, role, blocked: false };
  users.push(user);

  return res.status(201).json({ id: user.id, username: user.username, role: user.role });
});

app.post("/api/auth/login", async (req, res) => {
  const { username, password } = req.body;
  const user = users.find((u) => u.username === username);
  if (!user || user.blocked) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  return res.json({ accessToken: generateAccessToken(user) });
});

app.get(
  "/api/users",
  authMiddleware,
  roleMiddleware(["admin"]),
  cacheMiddleware(() => "users:all", USERS_CACHE_TTL),
  async (req, res) => {
    const data = users.map(({ id, username, role, blocked }) => ({ id, username, role, blocked }));
    await saveToCache(req.cacheKey, data, req.cacheTTL);
    return res.json({ source: "server", data });
  }
);

app.get(
  "/api/users/:id",
  authMiddleware,
  roleMiddleware(["admin"]),
  cacheMiddleware((req) => `users:${req.params.id}`, USERS_CACHE_TTL),
  async (req, res) => {
    const user = users.find((u) => u.id === req.params.id);
    if (!user) {
      return res.status(404).json({ error: "User not found" });
    }
    const data = { id: user.id, username: user.username, role: user.role, blocked: user.blocked };
    await saveToCache(req.cacheKey, data, req.cacheTTL);
    return res.json({ source: "server", data });
  }
);

app.put("/api/users/:id", authMiddleware, roleMiddleware(["admin"]), async (req, res) => {
  const user = users.find((u) => u.id === req.params.id);
  if (!user) {
    return res.status(404).json({ error: "User not found" });
  }

  if (typeof req.body.username === "string") {
    user.username = req.body.username;
  }
  if (typeof req.body.role === "string") {
    user.role = req.body.role;
  }
  if (typeof req.body.blocked === "boolean") {
    user.blocked = req.body.blocked;
  }

  await invalidateUsersCache(user.id);
  return res.json({ id: user.id, username: user.username, role: user.role, blocked: user.blocked });
});

app.post("/api/products", authMiddleware, roleMiddleware(["seller", "admin"]), async (req, res) => {
  const { name, price, description } = req.body;
  if (!name || typeof price !== "number") {
    return res.status(400).json({ error: "name and numeric price are required" });
  }
  const product = { id: String(nextProductId++), name, price, description: description || "" };
  products.push(product);
  await invalidateProductsCache();
  return res.status(201).json(product);
});

app.get(
  "/api/products",
  authMiddleware,
  cacheMiddleware(() => "products:all", PRODUCTS_CACHE_TTL),
  async (req, res) => {
    await saveToCache(req.cacheKey, products, req.cacheTTL);
    return res.json({ source: "server", data: products });
  }
);

app.get(
  "/api/products/:id",
  authMiddleware,
  cacheMiddleware((req) => `products:${req.params.id}`, PRODUCTS_CACHE_TTL),
  async (req, res) => {
    const product = products.find((p) => p.id === req.params.id);
    if (!product) {
      return res.status(404).json({ error: "Product not found" });
    }
    await saveToCache(req.cacheKey, product, req.cacheTTL);
    return res.json({ source: "server", data: product });
  }
);

app.patch("/api/products/:id", authMiddleware, roleMiddleware(["seller", "admin"]), async (req, res) => {
  const product = products.find((p) => p.id === req.params.id);
  if (!product) {
    return res.status(404).json({ error: "Product not found" });
  }
  Object.assign(product, req.body);
  await invalidateProductsCache(product.id);
  return res.json(product);
});

app.delete("/api/products/:id", authMiddleware, roleMiddleware(["admin"]), async (req, res) => {
  const index = products.findIndex((p) => p.id === req.params.id);
  if (index === -1) {
    return res.status(404).json({ error: "Product not found" });
  }
  products.splice(index, 1);
  await invalidateProductsCache(req.params.id);
  return res.json({ message: "Product deleted" });
});

app.get("/docs.json", (_req, res) => {
  res.json(openApiSpec);
});

app.use("/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

async function bootstrap() {
  await redisClient.connect();
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`cache-api started on ${PORT}`);
  });
}

bootstrap().catch((error) => {
  console.error("cache-api failed:", error.message);
  process.exit(1);
});
