import type { AppLanguage } from './I18n';

const keys = ['events.EVENT_ACTOR_SET_FLIP', 'events.description.EVENT_ACTOR_SET_FLIP', 'events.flip.axis', 'events.flip.operation',
  'events.flip.horizontal', 'events.flip.vertical', 'events.flip.both', 'events.flip.enable', 'events.flip.disable', 'events.flip.toggle', 'events.flip.help'];
const rows: Record<AppLanguage, string[]> = {
  en_US: ['Actor Flip', 'Mirrors an actor or player horizontally, vertically or both, independently of its animation.', 'Axis', 'Action', 'Horizontal', 'Vertical', 'Both axes', 'Enable', 'Disable', 'Toggle',
    'Configure once in On Init. The flip stays active during movement, animations and Copy Actor Properties. It mirrors the current image while keeping the actor position and collision unchanged. Toggle reverses the selected flip each time it runs.'],
  pt_BR: ['Flip do ator', 'Espelha o ator ou player na horizontal, vertical ou nos dois eixos, independentemente da animação.', 'Eixo', 'Ação', 'Horizontal', 'Vertical', 'Ambos os eixos', 'Ativar', 'Desativar', 'Alternar',
    'Configure uma vez no On Init. O flip permanece durante movimentos, animações e Copy Actor Properties. Espelha a imagem atual mantendo a posição e a colisão do ator. Alternar inverte o flip selecionado a cada execução.'],
  es_ES: ['Reflejar actor', 'Refleja al actor o jugador horizontalmente, verticalmente o en ambos ejes, independientemente de la animación.', 'Eje', 'Acción', 'Horizontal', 'Vertical', 'Ambos ejes', 'Activar', 'Desactivar', 'Alternar',
    'Configura una vez en On Init. El reflejo permanece durante el movimiento, las animaciones y Copy Actor Properties. Refleja la imagen actual manteniendo la posición y la colisión del actor. Alternar invierte el reflejo seleccionado en cada ejecución.'],
  fr_FR: ['Retourner l’acteur', 'Retourne l’acteur ou le joueur horizontalement, verticalement ou sur les deux axes, indépendamment de l’animation.', 'Axe', 'Action', 'Horizontal', 'Vertical', 'Les deux axes', 'Activer', 'Désactiver', 'Inverser',
    'Configurez une fois dans On Init. Le retournement reste actif pendant les mouvements, les animations et Copy Actor Properties. Il retourne l’image actuelle en conservant la position et les collisions. Inverser change le retournement sélectionné à chaque exécution.'],
  ar_SA: ['عكس الشخصية', 'يعكس الشخصية أو اللاعب أفقيًا أو رأسيًا أو على المحورين بشكل مستقل عن الحركة.', 'المحور', 'الإجراء', 'أفقي', 'رأسي', 'المحوران', 'تفعيل', 'تعطيل', 'تبديل',
    'اضبطه مرة واحدة في On Init. يبقى الانعكاس أثناء الحركة والرسوم المتحركة وCopy Actor Properties. يعكس الصورة الحالية مع الحفاظ على موضع الشخصية وتصادمها. يغيّر التبديل الانعكاس المحدد عند كل تنفيذ.'],
};
export const actorFlipCatalogs = Object.fromEntries(Object.entries(rows).map(([language, values]) =>
  [language, Object.fromEntries(keys.map((key, index) => [key, values[index]]))])) as Record<AppLanguage, Record<string, string>>;
