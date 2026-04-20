namespace SalesSaas.Domain.Common;

public readonly record struct Result<T>(T? Value, string? Error, string? Code)
{
    public bool IsSuccess => Error is null;
    public bool IsFailure => !IsSuccess;

    public static Result<T> Ok(T value) => new(value, null, null);
    public static Result<T> Fail(string code, string error) => new(default, error, code);
}

public readonly record struct Result(string? Error, string? Code)
{
    public bool IsSuccess => Error is null;
    public bool IsFailure => !IsSuccess;
    public static Result Ok() => default;
    public static Result Fail(string code, string error) => new(error, code);
}
