FROM node:22-bookworm-slim AS frontend
WORKDIR /src/frontend
COPY frontend/academic-survey-system-web/package.json frontend/academic-survey-system-web/package-lock.json ./
RUN npm ci
COPY frontend/academic-survey-system-web/ ./
RUN npm run build

FROM mcr.microsoft.com/dotnet/sdk:8.0-bookworm-slim AS backend
WORKDIR /src
COPY backend/src/ ./backend/src/
RUN dotnet publish backend/src/AcademicSurveySystem.Api/AcademicSurveySystem.Api.csproj \
    --configuration Release --output /publish

FROM mcr.microsoft.com/dotnet/aspnet:8.0-bookworm-slim AS runtime
WORKDIR /app
ENV ASPNETCORE_HTTP_PORTS=10000
EXPOSE 10000
COPY --from=backend /publish/ ./
COPY --from=frontend /src/frontend/dist/ ./wwwroot/
USER $APP_UID
ENTRYPOINT ["dotnet", "AcademicSurveySystem.Api.dll"]
