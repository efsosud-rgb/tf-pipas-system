<?php

namespace Tests\Feature;

use App\Models\BomItem;
use App\Models\Material;
use App\Models\Product;
use App\Models\ProductionOrder;
use App\Models\Sale;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class CriticalFlowsTest extends TestCase
{
    use RefreshDatabase;

    public function test_login_returns_a_personal_access_token(): void
    {
        $user = User::factory()->create([
            'email' => 'owner@example.test',
            'password' => 'a-strong-test-password',
        ]);

        $response = $this->postJson('/api/auth/login', [
            'email' => 'owner@example.test',
            'password' => 'a-strong-test-password',
        ]);

        $response->assertOk()
            ->assertJsonPath('token_type', 'Bearer')
            ->assertJsonStructure(['token', 'user' => ['id', 'name', 'email']]);

        $this->assertDatabaseHas('personal_access_tokens', [
            'tokenable_id' => $user->id,
            'name' => 'tf-pipas-web',
        ]);
    }

    public function test_erp_routes_reject_requests_without_authentication(): void
    {
        $this->getJson('/api/products')->assertUnauthorized();
        $this->getJson('/api/financial/dre')->assertUnauthorized();
    }

    public function test_checkout_combines_duplicate_product_lines_before_stock_validation(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $product = Product::create([
            'code' => 'PIPA-001',
            'barcode' => '789000000001',
            'name' => 'Pipa Raia',
            'category' => 'raia',
            'price' => 3.50,
            'cost_price' => 1.20,
            'stock_qty' => 10,
            'min_stock' => 0,
        ]);

        $this->postJson('/api/pos/checkout', [
            'items' => [
                ['product_id' => $product->id, 'quantity' => 6],
                ['product_id' => $product->id, 'quantity' => 6],
            ],
            'payment_method' => 'cash',
            'amount_paid' => 42.00,
            'discount' => 0,
        ])->assertUnprocessable();

        $this->assertSame(10, (int) $product->fresh()->stock_qty);
        $this->assertSame(0, Sale::count());
    }

    public function test_checkout_rejects_payment_below_the_final_amount(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $product = Product::create([
            'code' => 'PIPA-002',
            'barcode' => '789000000002',
            'name' => 'Pipa Biquinho',
            'category' => 'biquinho',
            'price' => 10.00,
            'cost_price' => 4.00,
            'stock_qty' => 5,
            'min_stock' => 0,
        ]);

        $this->postJson('/api/pos/checkout', [
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
            'payment_method' => 'pix',
            'amount_paid' => 5.00,
            'manual_payment_confirmed' => true,
            'discount' => 0,
        ])->assertUnprocessable();

        $this->assertSame(5, (int) $product->fresh()->stock_qty);
        $this->assertSame(0, Sale::count());
    }

    public function test_production_cannot_complete_without_a_bom(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $product = Product::create([
            'code' => 'PIPA-003',
            'barcode' => '789000000003',
            'name' => 'Pipa sem BOM',
            'category' => 'raia',
            'price' => 5.00,
            'cost_price' => 1.00,
            'stock_qty' => 0,
            'min_stock' => 0,
        ]);

        $this->postJson('/api/production-orders', [
            'product_id' => $product->id,
            'quantity' => 5,
        ])->assertUnprocessable();

        $this->assertSame(0, (int) $product->fresh()->stock_qty);
        $this->assertSame(0, ProductionOrder::count());
    }

    public function test_production_does_not_consume_materials_when_stock_is_insufficient(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $product = Product::create([
            'code' => 'PIPA-004',
            'barcode' => '789000000004',
            'name' => 'Pipa com BOM',
            'category' => 'raia',
            'price' => 5.00,
            'cost_price' => 1.00,
            'stock_qty' => 0,
            'min_stock' => 0,
        ]);

        $material = Material::create([
            'code' => 'BAMBU-01',
            'name' => 'Bambu 50cm',
            'category' => 'bambu',
            'unit' => 'un',
            'stock_qty' => 2,
            'min_stock' => 0,
            'cost_unit' => 0.50,
        ]);

        BomItem::create([
            'product_id' => $product->id,
            'material_id' => $material->id,
            'quantity_required' => 1,
        ]);

        $this->postJson('/api/production-orders', [
            'product_id' => $product->id,
            'quantity' => 3,
        ])->assertUnprocessable();

        $this->assertSame(2.0, (float) $material->fresh()->stock_qty);
        $this->assertSame(0, (int) $product->fresh()->stock_qty);
        $this->assertSame(0, ProductionOrder::count());
    }

    public function test_financial_summary_uses_zero_for_an_empty_current_period(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->getJson('/api/financial/dre')
            ->assertOk()
            ->assertJsonPath('gross_revenue', 0)
            ->assertJsonPath('deductions_taxes', 0)
            ->assertJsonPath('cpv_materials', 0);

        $this->getJson('/api/financial/cashflow')
            ->assertOk()
            ->assertJsonPath('current_balance', 0)
            ->assertJsonPath('projected_balance', 0);
    }
    public function test_checkout_records_commercial_sale_without_fake_fiscal_authorization(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $product = Product::create([
            'code' => 'PIPA-005',
            'barcode' => '789000000005',
            'name' => 'Pipa Comercial',
            'category' => 'raia',
            'price' => 3.50,
            'cost_price' => 1.20,
            'stock_qty' => 4,
            'min_stock' => 0,
        ]);

        $response = $this->postJson('/api/pos/checkout', [
            'items' => [['product_id' => $product->id, 'quantity' => 2]],
            'payment_method' => 'cash',
            'amount_paid' => 10.00,
            'discount' => 0,
        ]);

        $response->assertCreated()
            ->assertJsonPath('sale.nfce_status', 'NAO_EMITIDA')
            ->assertJsonPath('sale.items.0.unit_cost', 1.2);

        $this->assertSame('SALE-', substr($response->json('sale.invoice_number'), 0, 5));
        $this->assertSame(2, (int) $product->fresh()->stock_qty);
    }

    public function test_checkout_requires_manual_confirmation_for_external_payment_methods(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $product = Product::create([
            'code' => 'PIPA-006',
            'barcode' => '789000000006',
            'name' => 'Pipa PIX',
            'category' => 'raia',
            'price' => 10.00,
            'cost_price' => 4.00,
            'stock_qty' => 3,
            'min_stock' => 0,
        ]);

        $this->postJson('/api/pos/checkout', [
            'items' => [['product_id' => $product->id, 'quantity' => 1]],
            'payment_method' => 'pix',
            'amount_paid' => 10.00,
            'manual_payment_confirmed' => false,
        ])->assertUnprocessable();

        $this->assertSame(3, (int) $product->fresh()->stock_qty);
        $this->assertSame(0, Sale::count());
    }

    public function test_production_uses_weighted_average_cost_for_existing_stock(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $product = Product::create([
            'code' => 'PIPA-007',
            'barcode' => '789000000007',
            'name' => 'Pipa com estoque anterior',
            'category' => 'raia',
            'price' => 10.00,
            'cost_price' => 2.00,
            'stock_qty' => 10,
            'min_stock' => 0,
        ]);

        $material = Material::create([
            'code' => 'SEDA-01',
            'name' => 'Seda especial',
            'category' => 'seda',
            'unit' => 'm2',
            'stock_qty' => 20,
            'min_stock' => 0,
            'cost_unit' => 3.00,
        ]);

        BomItem::create([
            'product_id' => $product->id,
            'material_id' => $material->id,
            'quantity_required' => 2,
        ]);

        $this->postJson('/api/production-orders', [
            'product_id' => $product->id,
            'quantity' => 5,
        ])->assertCreated();

        $this->assertSame(15, (int) $product->fresh()->stock_qty);
        $this->assertEquals(3.33, (float) $product->fresh()->cost_price);
        $this->assertEquals(10.0, (float) $material->fresh()->stock_qty);
    }

    public function test_production_rejects_existing_stock_without_a_registered_unit_cost(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $product = Product::create([
            'code' => 'PIPA-008',
            'barcode' => '789000000008',
            'name' => 'Pipa sem custo histórico',
            'category' => 'raia',
            'price' => 10.00,
            'cost_price' => 0,
            'stock_qty' => 5,
            'min_stock' => 0,
        ]);

        $material = Material::create([
            'code' => 'COLA-01',
            'name' => 'Cola PVA',
            'category' => 'cola',
            'unit' => 'ml',
            'stock_qty' => 50,
            'min_stock' => 0,
            'cost_unit' => 1.00,
        ]);

        BomItem::create([
            'product_id' => $product->id,
            'material_id' => $material->id,
            'quantity_required' => 2,
        ]);

        $this->postJson('/api/production-orders', [
            'product_id' => $product->id,
            'quantity' => 2,
        ])->assertUnprocessable();

        $this->assertSame(5, (int) $product->fresh()->stock_qty);
        $this->assertEquals(50.0, (float) $material->fresh()->stock_qty);
        $this->assertSame(0, ProductionOrder::count());
    }

}
