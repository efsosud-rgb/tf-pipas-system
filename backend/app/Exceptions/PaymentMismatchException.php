<?php

namespace App\Exceptions;

use RuntimeException;

/**
 * Sinaliza que a soma das formas de pagamento informadas não fecha com o
 * total da venda. Converte-se em resposta HTTP 422 com mensagem clara.
 */
class PaymentMismatchException extends RuntimeException
{
}
