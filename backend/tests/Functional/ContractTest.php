<?php

namespace App\Tests\Functional;

use Symfony\Bundle\FrameworkBundle\Test\KernelTestCase;
use Symfony\Component\Routing\RouterInterface;
use Symfony\Component\Yaml\Yaml;

/**
 * Серверные маршруты пишутся вручную, поэтому проверяем: набор операций
 * API в точности совпадает с контрактом.
 */
final class ContractTest extends KernelTestCase
{
    public function testRoutesMatchTheContract(): void
    {
        $spec = Yaml::parseFile(\dirname(__DIR__, 2).'/../contract/openapi.yaml');
        $declared = [];
        foreach ($spec['paths'] as $path => $operations) {
            foreach (array_keys($operations) as $method) {
                $declared[] = strtoupper((string) $method).' '.$path;
            }
        }

        $implemented = [];
        foreach (static::getContainer()->get(RouterInterface::class)->getRouteCollection() as $route) {
            if (!str_starts_with($route->getPath(), '/api/')) {
                continue;
            }
            foreach ($route->getMethods() as $method) {
                $implemented[] = $method.' '.$route->getPath();
            }
        }

        sort($declared);
        sort($implemented);
        self::assertSame($declared, $implemented);
    }
}
