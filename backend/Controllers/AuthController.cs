using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Kdys.Api.Data;
using Kdys.Api.Models;
using Kdys.Api.Services;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

namespace Kdys.Api.Controllers;

[ApiController]
[Route("api/[controller]")]
public class AuthController : ControllerBase
{
    private readonly KdysDbContext _db;
    private readonly IConfiguration _config;
    private readonly ILogger<AuthController> _logger;

    public AuthController(KdysDbContext db, IConfiguration config, ILogger<AuthController> logger)
    {
        _db = db;
        _config = config;
        _logger = logger;
    }

    /// <summary>
    /// Yönetim Paneli Girişi (Login)
    /// </summary>
    [HttpPost("login")]
    public async Task<IActionResult> Login([FromBody] LoginRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Username) || string.IsNullOrWhiteSpace(request.Password))
        {
            return BadRequest(new { success = false, message = "Kullanıcı adı ve şifre gereklidir." });
        }

        var user = await _db.Users.FirstOrDefaultAsync(u => u.Username.ToLower() == request.Username.Trim().ToLower());
        if (user == null || !user.IsActive || !PasswordService.VerifyPassword(request.Password, user.PasswordHash))
        {
            _logger.LogWarning("Başarısız giriş denemesi: {Username}", request.Username);
            return Unauthorized(new { success = false, message = "Hatalı kullanıcı adı veya şifre!" });
        }

        user.LastLoginAt = DateTime.UtcNow;
        await _db.SaveChangesAsync();

        var token = GenerateJwtToken(user);

        return Ok(new
        {
            success = true,
            token,
            user = new
            {
                user.Id,
                user.Username,
                user.FullName,
                role = user.Role.ToString(),
                user.LastLoginAt
            }
        });
    }

    /// <summary>
    /// Şifre Değiştirme
    /// </summary>
    [HttpPost("change-password")]
    public async Task<IActionResult> ChangePassword([FromBody] ChangePasswordRequest request)
    {
        var user = await _db.Users.FirstOrDefaultAsync(u => u.Username.ToLower() == request.Username.Trim().ToLower());
        if (user == null || !PasswordService.VerifyPassword(request.CurrentPassword, user.PasswordHash))
        {
            return BadRequest(new { success = false, message = "Mevcut şifreniz hatalı." });
        }

        if (string.IsNullOrWhiteSpace(request.NewPassword) || request.NewPassword.Length < 6)
        {
            return BadRequest(new { success = false, message = "Yeni şifre en az 6 karakter olmalıdır." });
        }

        user.PasswordHash = PasswordService.HashPassword(request.NewPassword);
        await _db.SaveChangesAsync();

        return Ok(new { success = true, message = "Şifreniz başarıyla güncellendi." });
    }

    /// <summary>
    /// Kullanıcı Listesi (Admin Paneli)
    /// </summary>
    [HttpGet("users")]
    public async Task<IActionResult> GetUsers()
    {
        var users = await _db.Users
            .Select(u => new
            {
                u.Id,
                u.Username,
                u.FullName,
                role = u.Role.ToString(),
                u.IsActive,
                u.CreatedAt,
                u.LastLoginAt
            })
            .ToListAsync();

        return Ok(users);
    }

    private string GenerateJwtToken(User user)
    {
        var jwtSecret = _config["Jwt:SecretKey"] ?? "YourSuperSecretJwtKeyForKdys2026Minimum32Chars";
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var claims = new[]
        {
            new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()),
            new Claim(ClaimTypes.Name, user.Username),
            new Claim(ClaimTypes.Role, user.Role.ToString()),
            new Claim("FullName", user.FullName ?? user.Username)
        };

        var token = new JwtSecurityToken(
            issuer: _config["Jwt:Issuer"] ?? "KDYS-Server",
            audience: _config["Jwt:Audience"] ?? "KDYS-Clients",
            claims: claims,
            expires: DateTime.UtcNow.AddDays(7), // 7 gün geçerli oturum
            signingCredentials: creds
        );

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}

public record LoginRequest(string Username, string Password);
public record ChangePasswordRequest(string Username, string CurrentPassword, string NewPassword);
