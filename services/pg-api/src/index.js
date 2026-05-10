const express = require("express");
const { DataTypes, Sequelize } = require("sequelize");
const swaggerUi = require("swagger-ui-express");

const app = express();
app.use(express.json());

const PORT = Number(process.env.PORT || 3000);
const DATABASE_URL = process.env.DATABASE_URL;

const sequelize = new Sequelize(DATABASE_URL, {
  dialect: "postgres",
  logging: false
});

const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "Practice 19 - PostgreSQL Users API",
    version: "1.0.0"
  },
  servers: [{ url: "/" }],
  components: {
    schemas: {
      UserCreateInput: {
        type: "object",
        required: ["first_name", "last_name", "age"],
        properties: {
          first_name: { type: "string", example: "Ivan" },
          last_name: { type: "string", example: "Petrov" },
          age: { type: "integer", example: 20 }
        }
      },
      UserUpdateInput: {
        type: "object",
        properties: {
          first_name: { type: "string", example: "Alex" },
          last_name: { type: "string", example: "Smirnov" },
          age: { type: "integer", example: 24 }
        }
      },
      User: {
        allOf: [
          { $ref: "#/components/schemas/UserCreateInput" },
          {
            type: "object",
            properties: {
              id: { type: "integer", example: 1 },
              createdAt: { type: "string", example: "2026-05-10T16:15:22.529Z" },
              updatedAt: { type: "string", example: "2026-05-10T16:15:22.529Z" }
            }
          }
        ]
      }
    }
  },
  paths: {
    "/api/users": {
      get: {
        summary: "Get all users",
        responses: {
          200: {
            description: "Users list",
            content: {
              "application/json": {
                schema: { type: "array", items: { $ref: "#/components/schemas/User" } }
              }
            }
          }
        }
      },
      post: {
        summary: "Create user",
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/UserCreateInput" }
            }
          }
        },
        responses: {
          201: {
            description: "Created",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/User" }
              }
            }
          }
        }
      }
    },
    "/api/users/{id}": {
      get: {
        summary: "Get user by id",
        parameters: [{ in: "path", name: "id", required: true, schema: { type: "integer" } }],
        responses: {
          200: {
            description: "User",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/User" }
              }
            }
          },
          404: { description: "Not found" }
        }
      },
      patch: {
        summary: "Update user by id",
        parameters: [{ in: "path", name: "id", required: true, schema: { type: "integer" } }],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: { $ref: "#/components/schemas/UserUpdateInput" }
            }
          }
        },
        responses: {
          200: {
            description: "Updated",
            content: {
              "application/json": {
                schema: { $ref: "#/components/schemas/User" }
              }
            }
          },
          404: { description: "Not found" }
        }
      },
      delete: {
        summary: "Delete user by id",
        parameters: [{ in: "path", name: "id", required: true, schema: { type: "integer" } }],
        responses: {
          200: { description: "Deleted" },
          404: { description: "Not found" }
        }
      }
    }
  }
};

const User = sequelize.define(
  "User",
  {
    id: { type: DataTypes.INTEGER, autoIncrement: true, primaryKey: true },
    first_name: { type: DataTypes.STRING, allowNull: false },
    last_name: { type: DataTypes.STRING, allowNull: false },
    age: { type: DataTypes.INTEGER, allowNull: false }
  },
  {
    tableName: "users",
    underscored: true
  }
);

app.post("/api/users", async (req, res) => {
  try {
    const user = await User.create(req.body);
    res.status(201).json(user);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get("/api/users", async (_req, res) => {
  const users = await User.findAll();
  res.json(users);
});

app.get("/api/users/:id", async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user) {
    return res.status(404).json({ error: "User not found" });
  }
  return res.json(user);
});

app.patch("/api/users/:id", async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user) {
    return res.status(404).json({ error: "User not found" });
  }

  await user.update(req.body);
  return res.json(user);
});

app.delete("/api/users/:id", async (req, res) => {
  const deleted = await User.destroy({ where: { id: req.params.id } });
  if (!deleted) {
    return res.status(404).json({ error: "User not found" });
  }
  return res.json({ message: "User deleted" });
});

app.get("/docs.json", (_req, res) => {
  res.json(openApiSpec);
});

app.use("/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

async function bootstrap() {
  await sequelize.authenticate();
  await sequelize.sync();
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`pg-api started on ${PORT}`);
  });
}

bootstrap().catch((error) => {
  console.error("pg-api failed:", error.message);
  process.exit(1);
});
