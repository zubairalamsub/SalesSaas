FROM mcr.microsoft.com/dotnet/sdk:9.0 AS build
WORKDIR /src

COPY src/SalesSaas.Domain/SalesSaas.Domain.csproj          src/SalesSaas.Domain/
COPY src/SalesSaas.Application/SalesSaas.Application.csproj src/SalesSaas.Application/
COPY src/SalesSaas.Infrastructure/SalesSaas.Infrastructure.csproj src/SalesSaas.Infrastructure/
COPY src/SalesSaas.Api/SalesSaas.Api.csproj               src/SalesSaas.Api/
RUN dotnet restore src/SalesSaas.Api/SalesSaas.Api.csproj

COPY src/SalesSaas.Domain/         src/SalesSaas.Domain/
COPY src/SalesSaas.Application/    src/SalesSaas.Application/
COPY src/SalesSaas.Infrastructure/ src/SalesSaas.Infrastructure/
COPY src/SalesSaas.Api/            src/SalesSaas.Api/

RUN dotnet publish src/SalesSaas.Api/SalesSaas.Api.csproj \
    -c Release -o /app --no-restore /p:UseAppHost=false

FROM mcr.microsoft.com/dotnet/aspnet:9.0 AS runtime
WORKDIR /app
COPY --from=build /app .
EXPOSE 8080
ENV ASPNETCORE_URLS=http://+:8080 \
    ASPNETCORE_ENVIRONMENT=Development \
    DOTNET_RUNNING_IN_CONTAINER=true
ENTRYPOINT ["dotnet", "SalesSaas.Api.dll"]
