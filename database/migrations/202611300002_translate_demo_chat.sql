UPDATE messages
SET body = 'Hi, Carlos! The intercom number is 42. Thank you.'
WHERE public_id = '91000000-0000-4000-8000-000000000001'
  AND body = 'Olá, Carlos! O interfone é o 42. Obrigada.';

UPDATE messages
SET body = 'Hi, Mariana! Perfect, I will be there at the agreed time.'
WHERE public_id = '91000000-0000-4000-8000-000000000002'
  AND body = 'Olá, Mariana! Perfeito, estarei aí no horário combinado.';
