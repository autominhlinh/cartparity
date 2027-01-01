<?php
declare(strict_types=1);

use PHPUnit\Framework\TestCase;
use Shopware\Core\Checkout\Cart\Cart;
use Shopware\Core\Checkout\Cart\Delivery\Struct\{Delivery,DeliveryCollection,DeliveryDate,DeliveryPosition,DeliveryPositionCollection,ShippingLocation};
use Shopware\Core\Checkout\Cart\LineItem\LineItem;
use Shopware\Core\Checkout\Cart\Price\Struct\{CalculatedPrice,CartPrice};
use Shopware\Core\Checkout\Cart\Tax\Struct\{CalculatedTaxCollection,TaxRuleCollection};
use Shopware\Core\Checkout\Shipping\ShippingMethodEntity;
use Shopware\Core\System\Country\CountryEntity;
use Shopware\Core\System\Currency\CurrencyEntity;
use Shopware\Core\System\SalesChannel\SalesChannelContext;
use Swag\AgenticCommerce\Ucp\Gateway\{ShippingOption,ShopwareFulfillmentMapper,ShopwareCartMapper,ShopwareOrderMapper,ShopwareCheckoutMapper};
use Ucp\Sdk\Domain\Checkout\CheckoutStatus;

require $argv[1].'/vendor/autoload.php';
foreach (['ShippingOption','ShopwareFulfillmentMapper','ShopwareCartMapper','ShopwareOrderMapper','ShopwareCheckoutMapper'] as $name) {
    require $argv[2].'/src/Ucp/Gateway/'.$name.'.php';
}
if (isset($argv[3])) {
    require $argv[2].'/tests/Unit/CartErrorFixture.php';
    return;
}

final class ShippingProbe extends TestCase {
    public function quote(string $service, float $cost, float $discount, string $currency): array {
        $price = static fn(float $v) => new CalculatedPrice($v,$v,new CalculatedTaxCollection(),new TaxRuleCollection());
        $cart = new Cart('example');
        $product = new LineItem('shirt',LineItem::PRODUCT_LINE_ITEM_TYPE,'shirt');
        $product->setPrice($price(18.0));
        $cart->add($product);
        if ($discount) {
            $off = new LineItem('sale',LineItem::PROMOTION_LINE_ITEM_TYPE);
            $off->setPrice($price(-$discount));
            $cart->getLineItems()->add($off);
        }
        $net = 18.0 - $discount;
        $cart->setPrice(new CartPrice($net+$cost,$net+$cost,$net,new CalculatedTaxCollection(),new TaxRuleCollection(),CartPrice::TAX_STATE_GROSS));
        $date = new DeliveryDate(new DateTimeImmutable('2027-01-10'),new DateTimeImmutable('2027-01-12'));
        $country = new CountryEntity();
        $country->setId('region');
        $method = new ShippingMethodEntity();
        $method->setId($service);
        $positions = new DeliveryPositionCollection([new DeliveryPosition('shirt',$product,1,$price(18),$date)]);
        $cart->setDeliveries(new DeliveryCollection([new Delivery($positions,$date,$method,ShippingLocation::createFromCountry($country),$price($cost))]));
        $money = new CurrencyEntity();
        $money->setIsoCode($currency);
        $context = $this->createStub(SalesChannelContext::class);
        $context->method('getShippingMethod')->willReturn($method);
        $context->method('getCurrency')->willReturn($money);
        $options = [new ShippingOption('standard','Standard',0),new ShippingOption('express','Express',500)];
        $shipment = (new ShopwareFulfillmentMapper())->toFulfillment($cart,$context,null,null,$options);
        $mapper = new ShopwareCheckoutMapper(new ShopwareCartMapper(),new ShopwareOrderMapper());
        $q = $mapper->toCheckout($cart,$context,'demo',CheckoutStatus::Incomplete,null,null,[],fulfillment:$shipment);
        $result = ['currency'=>$q->currency, 'totals'=>$q->totals, 'fulfillment'=>$q->extensions['fulfillment'], 'messages'=>$q->messages];
        if ($q->discounts) $result['discounts'] = $q->discounts;
        return $result;
    }
}
$probe = new ShippingProbe('quote');
$out = [];
foreach (['USD','EUR'] as $unit) {
    foreach ([['standard',0,0],['express',5,5],['express',0,5],['expired',0,0]] as [$name,$fee,$off]) {
        $out[] = $probe->quote($name,$fee,$off,$unit);
    }
}
echo json_encode($out,JSON_THROW_ON_ERROR);
