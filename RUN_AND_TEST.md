# Инструкция: запуск и тестирование всех практик

Этот файл описывает запуск всего стенда (практики 18-23) и базовые проверки.

## 1) Запуск

Требования:
- Docker Desktop (или Docker Engine + Compose plugin);
- свободные порты: `3001`, `3002`, `3003`, `5432`, `6379`, `8080`, `8081`, `27017`.

Команды:

```bash
docker compose up --build -d
docker ps
```

Остановка:

```bash
docker compose down
```

Полная очистка томов БД:

```bash
docker compose down -v
```

## 2) Swagger для тестирования

После старта открой:

- Практика 19 (PostgreSQL API): `http://localhost:3001/docs`
- Практика 20 (MongoDB API): `http://localhost:3002/docs`
- Практика 21 (Redis cache API): `http://localhost:3003/docs`

Raw OpenAPI JSON:

- `http://localhost:3001/docs.json`
- `http://localhost:3002/docs.json`
- `http://localhost:3003/docs.json`

## 3) Быстрый smoke test через curl

### Практика 19: PostgreSQL CRUD

```bash
curl -X POST http://localhost:3001/api/users -H "Content-Type: application/json" -d "{\"first_name\":\"Ivan\",\"last_name\":\"Petrov\",\"age\":20}"
curl http://localhost:3001/api/users
```

### Практика 20: MongoDB CRUD

```bash
curl -X POST http://localhost:3002/api/users -H "Content-Type: application/json" -d "{\"first_name\":\"Anna\",\"last_name\":\"Sidorova\",\"age\":21}"
curl http://localhost:3002/api/users
```

### Практика 21: Redis cache (users + products)

1. Зарегистрировать admin:

```bash
curl -X POST http://localhost:3003/api/auth/register -H "Content-Type: application/json" -d "{\"username\":\"admin\",\"password\":\"admin123\",\"role\":\"admin\"}"
```

2. Получить токен:

```bash
curl -X POST http://localhost:3003/api/auth/login -H "Content-Type: application/json" -d "{\"username\":\"admin\",\"password\":\"admin123\"}"
```

3. Два одинаковых запроса списка пользователей:

```bash
curl http://localhost:3003/api/users -H "Authorization: Bearer <TOKEN>"
curl http://localhost:3003/api/users -H "Authorization: Bearer <TOKEN>"
```

Ожидаемо:
- первый ответ: `"source":"server"`
- второй ответ: `"source":"cache"`

## 4) Практики 22-23: балансировка и контейнеризация

Nginx:

```bash
curl http://localhost:8080/
curl http://localhost:8080/
curl http://localhost:8080/
```

HAProxy:

```bash
curl http://localhost:8081/
curl http://localhost:8081/
```

Ожидаемо в ответах меняется поле `server` (например, `backend-1`, `backend-2`).

## 5) Что прикладывать в СДО

- ссылку на публичный репозиторий;
- при необходимости: скриншоты `docker ps`, Swagger страниц `/docs`, и примеров ответов curl.
