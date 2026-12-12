<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * server-icon.png validation. The panel has no GD/Intervention in composer,
 * so the browser canvas resizes/crops to 64x64 PNG and the server verifies
 * the result strictly: PNG signature, IHDR dimensions exactly 64x64, and a
 * sane size. Anything else is rejected before it reaches Wings.
 */
class ServerIcon
{
    public const int SIZE = 64;

    public const int MAX_BYTES = 262144; // 256 KiB, generous for a 64x64 PNG.

    private const string PNG_SIGNATURE = "\x89PNG\r\n\x1a\n";

    /** @throws HttpException when the bytes are not a 64x64 PNG */
    public static function assertValid(string $bytes): void
    {
        throw_if($bytes === '' || mb_strlen($bytes, '8bit') > self::MAX_BYTES, HttpException::class, 422, 'Server icon must be a PNG under 256 KiB.');
        throw_unless(str_starts_with($bytes, self::PNG_SIGNATURE), HttpException::class, 422, 'Server icon must be a PNG image.');
        // IHDR is the first chunk: 4-byte length, "IHDR", width, height.
        throw_if(mb_strlen($bytes, '8bit') < 24 || mb_substr($bytes, 12, 4, '8bit') !== 'IHDR', HttpException::class, 422, 'Server icon PNG is corrupted.');
        /** @var array{width: int, height: int}|false $dimensions */
        $dimensions = unpack('Nwidth/Nheight', mb_substr($bytes, 16, 8, '8bit'));
        $width = $dimensions === false ? 0 : $dimensions['width'];
        $height = $dimensions === false ? 0 : $dimensions['height'];
        throw_unless($width === self::SIZE && $height === self::SIZE, HttpException::class, 422, 'Server icon must be exactly 64x64 pixels (got '.$width.'x'.$height.').');
    }

    public static function isValid(string $bytes): bool
    {
        try {
            self::assertValid($bytes);

            return true;
        } catch (HttpException) {
            return false;
        }
    }
}
