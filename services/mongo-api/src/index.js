const express = require("express");
const mongoose = require("mongoose");
const swaggerUi = require("swagger-ui-express");

const app = express();
app.use(express.json());

const PORT = Number(process.env.PORT || 3000);
const MONGO_URL = process.env.MONGO_URL;

const openApiSpec = {
  openapi: "3.0.3",
  info: {
    title: "Practice 20 - MongoDB Users API",
    version: "1.0.0"
  },
  servers: [{ url: "/" }],
  components: {
    schemas: {
      UserCreateInput: {
        type: "object",
        required: ["first_name", "last_name", "age"],
        properties: {
          first_name: { type: "string", example: "Anna" },
          last_name: { type: "string", example: "Sidorova" },
          age: { type: "integer", example: 21 }
        }
      },
      UserUpdateInput: {
        type: "object",
        properties: {
          first_name: { type: "string", example: "Maria" },
          last_name: { type: "string", example: "Ivanova" },
          age: { type: "integer", example: 25 }
        }
      },
      User: {
        allOf: [
          { $ref: "#/components/schemas/UserCreateInput" },
          {
            type: "object",
            properties: {
              _id: { type: "string", example: "6a00aea4727996dee378c1be" },
              id: { type: "integer", example: 1 },
              created_at: { type: "string", example: "2026-05-10T16:13:24.083Z" },
              updated_at: { type: "string", example: "2026-05-10T16:13:24.083Z" }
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

const counterSchema = new mongoose.Schema({
  name: { type: String, required: true, unique: true },
  seq: { type: Number, default: 0 }
});

const userSchema = new mongoose.Schema(
  {
    id: { type: Number, unique: true },
    first_name: { type: String, required: true },
    last_name: { type: String, required: true },
    age: { type: Number, required: true }
  },
  { timestamps: { createdAt: "created_at", updatedAt: "updated_at" } }
);

userSchema.pre("save", async function assignId(next) {
  if (!this.isNew || this.id) {
    return next();
  }

  const counter = await Counter.findOneAndUpdate(
    { name: "users" },
    { $inc: { seq: 1 } },
    { upsert: true, new: true }
  );

  this.id = counter.seq;
  return next();
});

const Counter = mongoose.model("Counter", counterSchema);
const User = mongoose.model("User", userSchema);

app.post("/api/users", async (req, res) => {
  try {
    const user = await User.create(req.body);
    res.status(201).json(user);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get("/api/users", async (_req, res) => {
  const users = await User.find().sort({ id: 1 });
  res.json(users);
});

app.get("/api/users/:id", async (req, res) => {
  const user = await User.findOne({ id: Number(req.params.id) });
  if (!user) {
    return res.status(404).json({ error: "User not found" });
  }
  return res.json(user);
});

app.patch("/api/users/:id", async (req, res) => {
  const user = await User.findOneAndUpdate(
    { id: Number(req.params.id) },
    req.body,
    { new: true }
  );

  if (!user) {
    return res.status(404).json({ error: "User not found" });
  }
  return res.json(user);
});

app.delete("/api/users/:id", async (req, res) => {
  const user = await User.findOneAndDelete({ id: Number(req.params.id) });
  if (!user) {
    return res.status(404).json({ error: "User not found" });
  }
  return res.json({ message: "User deleted" });
});

app.get("/docs.json", (_req, res) => {
  res.json(openApiSpec);
});

app.use("/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

async function bootstrap() {
  await mongoose.connect(MONGO_URL);
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`mongo-api started on ${PORT}`);
  });
}

bootstrap().catch((error) => {
  console.error("mongo-api failed:", error.message);
  process.exit(1);
});
