<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Material;
use Illuminate\Http\Request;

class MaterialController extends Controller
{
    private function rules(?Material $material = null): array
    {
        $id = $material?->id;

        return [
            'code' => ['required', 'string', 'max:100', 'unique:materials,code' . ($id ? ',' . $id : '')],
            'name' => ['required', 'string', 'max:255'],
            'category' => ['required', 'string', 'max:100'],
            'unit' => ['required', 'string', 'max:30'],
            'stock_qty' => ['required', 'numeric', 'min:0'],
            'min_stock' => ['nullable', 'numeric', 'min:0'],
            'cost_unit' => ['required', 'numeric', 'min:0'],
        ];
    }

    public function index()
    {
        return response()->json(Material::orderBy('name')->get());
    }

    public function store(Request $request)
    {
        $material = Material::create($request->validate($this->rules()));
        return response()->json($material, 201);
    }

    public function show(Material $material)
    {
        return response()->json($material);
    }

    public function update(Request $request, Material $material)
    {
        $material->update($request->validate($this->rules($material)));
        return response()->json($material->fresh());
    }

    public function destroy(Material $material)
    {
        if ($material->bomItems()->exists()) {
            return response()->json([
                'message' => 'Este insumo está vinculado à composição de produtos e não pode ser removido.',
            ], 409);
        }

        $material->delete();

        return response()->json(['message' => 'Material removido.']);
    }
}
