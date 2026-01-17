FROM node:20-alpine
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install
COPY . .
ENV DATABASE_URL="file:/data/db.sqlite"
RUN npm run prisma:generate
RUN npm run build
CMD ["sh", "-c", "npm run prisma:migrate && node dist/index.js"]
