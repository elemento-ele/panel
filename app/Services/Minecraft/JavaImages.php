<?php

declare(strict_types=1);

namespace Pterodactyl\Services\Minecraft;

use Symfony\Component\HttpKernel\Exception\HttpException;

/**
 * The standard Pterodactyl Java yolks offered by the Java version switcher.
 * Only these images can be selected through it — never arbitrary input.
 */
class JavaImages
{
    /** @var array<int, string> */
    public const array IMAGES = [
        8 => 'ghcr.io/pterodactyl/yolks:java_8',
        17 => 'ghcr.io/pterodactyl/yolks:java_17',
        21 => 'ghcr.io/pterodactyl/yolks:java_21',
        25 => 'ghcr.io/pterodactyl/yolks:java_25',
    ];

    public static function imageFor(int $java): string
    {
        return self::IMAGES[$java]
            ?? throw new HttpException(422, 'Choose Java 8, 17, 21 or 25.');
    }

    /**
     * Honest compatibility note for a Java choice against the server's
     * recorded Minecraft version, or null when it looks fine / unknown.
     */
    public static function warningFor(int $java, ?string $gameVersion): ?string
    {
        $minimum = SoftwareCatalog::javaForGameVersion($gameVersion);
        if ($minimum !== null && $java < $minimum) {
            return 'Minecraft '.$gameVersion.' needs Java '.$minimum.' or newer. Java '.$java.' will not start this server.';
        }
        if ($gameVersion !== null && $minimum !== null && $java > $minimum && $minimum <= 8) {
            return 'Old Minecraft versions ('.$gameVersion.') and old plugins can break on Java '.$java.'. Java 8 is the safe choice for 1.16 and older.';
        }

        return null;
    }

    /**
     * @return list<array{java: int, image: string, warning: string|null}>
     */
    public static function options(?string $gameVersion): array
    {
        return array_map(
            fn (int $java, string $image): array => [
                'java' => $java,
                'image' => $image,
                'warning' => self::warningFor($java, $gameVersion),
            ],
            array_keys(self::IMAGES),
            array_values(self::IMAGES),
        );
    }
}
