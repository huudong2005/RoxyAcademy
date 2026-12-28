using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;
using RoxyAcademy.Api.Converters;
using RoxyAcademy.Api.Data;
using System.Text;
using Microsoft.AspNetCore.Identity;
using RoxyAcademy.Api.Models;
using RoxyAcademy.Api.Services;
using Microsoft.OpenApi.Models;
using Microsoft.Extensions.FileProviders;
// 1. Thêm dòng này lên nhóm using ở trên cùng của file
using Scalar.AspNetCore;

// Tạo sẵn thư mục wwwroot/uploads trước CreateBuilder để tránh WebRootPath bị null trong ASP.NET Core
var defaultWebRoot = Path.Combine(Directory.GetCurrentDirectory(), "wwwroot");
Directory.CreateDirectory(Path.Combine(defaultWebRoot, "uploads"));

var builder = WebApplication.CreateBuilder(args);

var contentWebRoot = Path.Combine(builder.Environment.ContentRootPath, "wwwroot");
Directory.CreateDirectory(Path.Combine(contentWebRoot, "uploads"));
if (string.IsNullOrEmpty(builder.Environment.WebRootPath))
{
    builder.Environment.WebRootPath = contentWebRoot;
    builder.Environment.WebRootFileProvider = new PhysicalFileProvider(contentWebRoot);
}

// 1. Cấu hình CORS - Giới hạn đúng các origin hợp lệ của hệ thống (dev + production + Zalo Mini App)
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>()
    ?? [
        "http://localhost:5173",
        "http://localhost:3000",
        "https://admin.roxy.edu.vn",
        "https://roxy.edu.vn",
        "https://h5.zdn.vn",
        "zbrowser://h5.zdn.vn"
    ];

builder.Services.AddCors(options =>
{
    options.AddPolicy("RoxyCors", policy =>
    {
        policy.WithOrigins(allowedOrigins)
              .AllowAnyMethod()
              .AllowAnyHeader()
              .WithExposedHeaders("Content-Disposition");
    });
});

builder.Services.AddHttpClient();
builder.Services.AddControllers()
    .AddJsonOptions(options =>
    {
        options.JsonSerializerOptions.Converters.Add(new UtcDateTimeJsonConverter());
        options.JsonSerializerOptions.Converters.Add(new NullableUtcDateTimeJsonConverter());
    });
builder.Services.AddOpenApi(options =>
{
    options.AddDocumentTransformer((document, context, cancellationToken) =>
    {
        document.Components ??= new OpenApiComponents();
        document.Components.SecuritySchemes ??= new Dictionary<string, OpenApiSecurityScheme>();
        document.Components.SecuritySchemes["Bearer"] = new OpenApiSecurityScheme
        {
            Type = SecuritySchemeType.Http,
            Scheme = "bearer",
            BearerFormat = "JWT",
            Description = "Nhập chuỗi JWT Token của bạn vào đây"
        };
        return Task.CompletedTask;
    });
});

// Đăng ký DbContext
builder.Services.AddDbContext<RoxyDbContext>(options =>
    options.UseSqlServer(builder.Configuration.GetConnectionString("Default")));

builder.Services.AddScoped<ITokenService, TokenService>();
builder.Services.AddScoped<ITuitionService, TuitionService>();
builder.Services.AddScoped<IMonthlyBillingService, MonthlyBillingService>();
builder.Services.AddScoped<IMonthlyReportService, MonthlyReportService>();
builder.Services.AddSingleton<IAttendancePdfService, AttendancePdfService>();
builder.Services.AddSingleton<ITuitionPdfService, TuitionPdfService>();
builder.Services.AddSingleton<IPaymentPdfService, PaymentPdfService>();
builder.Services.AddSingleton<IMonthlyReportPdfService, MonthlyReportPdfService>();
builder.Services.AddHostedService<MonthlyBillingBackgroundService>();
builder.Services.AddSingleton<IPasswordHasher<User>, PasswordHasher<User>>();

// 2. Thiết lập JWT Authentication
var jwtKey = builder.Configuration["Jwt:Key"] ?? throw new InvalidOperationException("JWT Key is missing.");
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
    .AddJwtBearer(options =>
    {
        options.MapInboundClaims = false;
        options.TokenValidationParameters = new TokenValidationParameters
        {
            ValidateIssuerSigningKey = true,
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
            ValidateIssuer = true,
            ValidIssuer = builder.Configuration["Jwt:Issuer"],
            ValidateAudience = true,
            ValidAudience = builder.Configuration["Jwt:Audience"],
            ValidateLifetime = true,
            ClockSkew = TimeSpan.Zero,
            NameClaimType = "name",
            RoleClaimType = "role"
        };
    });

var app = builder.Build();

if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    // 2. Thêm khối cấu hình giao diện Scalar này vào
    app.MapScalarApiReference(options =>
    {
        options.WithTitle("Roxy Academy API");
        options.Authentication = new ScalarAuthenticationOptions
        {
            PreferredSecurityScheme = "Bearer"
        };
    });
}

// Seed tài khoản SuperAdmin ban đầu nếu có cấu hình Seed:AdminPassword và DB chưa có SuperAdmin
var seedPassword = app.Configuration["Seed:AdminPassword"];
if (!string.IsNullOrWhiteSpace(seedPassword))
{
    if (!app.Environment.IsDevelopment())
    {
        app.Logger.LogWarning("CẢNH BÁO BẢO MẬT [PRODUCTION]: Cấu hình 'Seed:AdminPassword' vẫn đang tồn tại trên môi trường Production. Sau lần đăng nhập SuperAdmin đầu tiên, vui lòng XÓA ngay 'Seed:AdminPassword' khỏi web.config / biến môi trường để tài khoản gốc không bị tạo lại nếu DB trống.");
    }

    try
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<RoxyDbContext>();
        var hasher = scope.ServiceProvider.GetRequiredService<IPasswordHasher<User>>();

        if (!db.Users.Any(u => u.Role == "SuperAdmin"))
        {
            var admin = new User
            {
                PhoneNumber = "0900000000",
                FullName = "Super Admin",
                Role = "SuperAdmin",
                PreferredLanguage = "vi",
                IsActive = true
            };
            admin.PasswordHash = hasher.HashPassword(admin, seedPassword);
            db.Users.Add(admin);
            db.SaveChanges();
            app.Logger.LogInformation("Đã khởi tạo tài khoản SuperAdmin mặc định (SĐT: 0900000000).");

            if (!app.Environment.IsDevelopment())
            {
                app.Logger.LogWarning("CẢNH BÁO BẢO MẬT [PRODUCTION]: Tài khoản SuperAdmin gốc vừa được tạo trên Production. Sau lần đăng nhập SuperAdmin đầu tiên, vui lòng XÓA ngay 'Seed:AdminPassword' khỏi web.config / biến môi trường để tài khoản gốc không bị tạo lại nếu DB trống.");
            }
        }
    }
    catch (Exception ex)
    {
        app.Logger.LogWarning(ex, "Không thể seed SuperAdmin khi khởi động ứng dụng (có thể DB chưa khởi tạo bảng hoặc lỗi kết nối).");
    }
}

app.UseHttpsRedirection();

// Phục vụ file tĩnh (ảnh đã upload trong wwwroot/uploads/...)
app.UseStaticFiles();

// 3. Kích hoạt CORS (Phải đặt trước Auth)
app.UseCors("RoxyCors");

// 4. Kích hoạt Authentication & Authorization
app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();