# Build the React frontend with the API served from the same origin.
FROM node:20-alpine AS ui-build
WORKDIR /ui
COPY ui/package*.json ./
RUN npm install
COPY ui/ .
ENV VITE_API_BASE_URL=/api
RUN npm run build

# Build the Java 17 backend.
FROM maven:3.9-eclipse-temurin-17 AS java-build
WORKDIR /app
COPY pom.xml .
COPY src ./src
RUN mvn clean package -DskipTests

# Package the frontend and backend into one runtime image.
FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=java-build /app/target/cachescope-1.0.0.jar cachescope.jar
COPY --from=ui-build /ui/dist ./static
EXPOSE 8080
CMD ["sh", "-c", "java -Xmx384m -jar cachescope.jar serve --host 0.0.0.0 --port ${PORT:-8080}"]
