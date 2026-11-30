<?php

declare(strict_types=1);

namespace ChezVoust\Modules\Catalog;

use ChezVoust\Core\Validator;

final class PromotionEffects
{
    public static function validate(?array $effects): ?array
    {
        if ($effects === null) {
            return null;
        }

        $effects = Validator::validate($effects, [
            'circle' => ['required', 'array'], 'band' => ['required', 'array'],
        ]);
        $color = ['required', 'string', 'regex:/^#[a-fA-F0-9]{6}$/D'];
        $percent = ['required', 'integer', 'min:0', 'max:100'];
        $circle = Validator::validate($effects['circle'], [
            'enabled' => ['required', 'boolean'], 'color' => $color,
            'x' => $percent, 'y' => $percent,
            'size' => ['required', 'integer', 'min:15', 'max:120'],
        ]);
        $band = Validator::validate($effects['band'], [
            'enabled' => ['required', 'boolean'], 'color' => $color,
            'width' => ['required', 'integer', 'min:10', 'max:70'], 'opacity' => $percent,
        ]);

        return [
            'circle' => [
                'enabled' => (bool) $circle['enabled'], 'color' => $circle['color'],
                'x' => (int) $circle['x'], 'y' => (int) $circle['y'], 'size' => (int) $circle['size'],
            ],
            'band' => [
                'enabled' => (bool) $band['enabled'], 'color' => $band['color'],
                'width' => (int) $band['width'], 'opacity' => (int) $band['opacity'],
            ],
        ];
    }
}
