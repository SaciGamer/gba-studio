import type { AppLanguage } from "./I18n";

export const blendCatalogs: Record<AppLanguage, Record<string, string>> = {
  "en_US": {
    "events.EVENT_ACTOR_SET_BLEND": "Actor Blend",
    "events.EVENT_BACKGROUND_SET_BLEND": "Background Blend",
    "events.description.EVENT_ACTOR_SET_BLEND": "Enables or disables blending for the selected actor or player in this scene.",
    "events.description.EVENT_BACKGROUND_SET_BLEND": "Selects the background layer as a Top and/or Bottom blend participant.",
    "events.blend.topWeight": "Top weight (%)",
    "events.blend.bottomWeight": "Bottom weight (%)",
    "events.blend.enabled": "Participate in blend",
    "events.blend.top": "Top participant",
    "events.blend.bottom": "Bottom participant",
    "events.blend.help": "Weights are shared by all participants in this scene. Fades temporarily suspend transparency and restore it after Fade In. Background priorities determine which layer is on top.",
    "events.description.EVENT_BLEND_ALPHA": "Sets the shared Top and Bottom transparency weights for this scene."
  },
  "pt_BR": {
    "events.EVENT_ACTOR_SET_BLEND": "Blend do ator",
    "events.EVENT_BACKGROUND_SET_BLEND": "Blend do background",
    "events.description.EVENT_ACTOR_SET_BLEND": "Ativa ou desativa o blend do ator ou player selecionado nesta cena.",
    "events.description.EVENT_BACKGROUND_SET_BLEND": "Seleciona a camada de background como participante Top e/ou Bottom do blend.",
    "events.blend.topWeight": "Peso Top (%)",
    "events.blend.bottomWeight": "Peso Bottom (%)",
    "events.blend.enabled": "Participar do blend",
    "events.blend.top": "Participar como Top",
    "events.blend.bottom": "Participar como Bottom",
    "events.blend.help": "Os pesos são compartilhados pelos participantes desta cena. Fades suspendem a transparência e a restauram após o Fade In. A prioridade determina qual camada fica acima.",
    "events.description.EVENT_BLEND_ALPHA": "Define os pesos globais Top e Bottom da transparência desta cena."
  },
  "es_ES": {
    "events.EVENT_ACTOR_SET_BLEND": "Mezcla del actor",
    "events.EVENT_BACKGROUND_SET_BLEND": "Mezcla del fondo",
    "events.description.EVENT_ACTOR_SET_BLEND": "Activa o desactiva la mezcla del actor o jugador seleccionado en esta escena.",
    "events.description.EVENT_BACKGROUND_SET_BLEND": "Selecciona la capa de fondo como participante superior y/o inferior.",
    "events.blend.topWeight": "Peso superior (%)",
    "events.blend.bottomWeight": "Peso inferior (%)",
    "events.blend.enabled": "Participar en la mezcla",
    "events.blend.top": "Participante superior",
    "events.blend.bottom": "Participante inferior",
    "events.blend.help": "Los pesos se comparten en esta escena. Las transiciones suspenden la transparencia y la restauran al terminar Fade In. La prioridad determina qué capa queda encima.",
    "events.description.EVENT_BLEND_ALPHA": "Define los pesos superior e inferior de la transparencia de esta escena."
  },
  "fr_FR": {
    "events.EVENT_ACTOR_SET_BLEND": "Mélange de l’acteur",
    "events.EVENT_BACKGROUND_SET_BLEND": "Mélange du fond",
    "events.description.EVENT_ACTOR_SET_BLEND": "Active ou désactive le mélange de l’acteur ou du joueur dans cette scène.",
    "events.description.EVENT_BACKGROUND_SET_BLEND": "Sélectionne le calque de fond comme participant supérieur et/ou inférieur.",
    "events.blend.topWeight": "Poids supérieur (%)",
    "events.blend.bottomWeight": "Poids inférieur (%)",
    "events.blend.enabled": "Participer au mélange",
    "events.blend.top": "Participant supérieur",
    "events.blend.bottom": "Participant inférieur",
    "events.blend.help": "Les poids sont partagés dans cette scène. Les fondus suspendent la transparence et la restaurent après Fade In. La priorité détermine le calque supérieur.",
    "events.description.EVENT_BLEND_ALPHA": "Définit les poids supérieur et inférieur de la transparence de cette scène."
  },
  "ar_SA": {
    "events.EVENT_ACTOR_SET_BLEND": "مزج الشخصية",
    "events.EVENT_BACKGROUND_SET_BLEND": "مزج الخلفية",
    "events.description.EVENT_ACTOR_SET_BLEND": "يفعّل أو يعطّل المزج للشخصية أو اللاعب المحدد في هذا المشهد.",
    "events.description.EVENT_BACKGROUND_SET_BLEND": "يحدد طبقة الخلفية كطرف علوي أو سفلي في المزج.",
    "events.blend.topWeight": "وزن الطرف العلوي (%)",
    "events.blend.bottomWeight": "وزن الطرف السفلي (%)",
    "events.blend.enabled": "المشاركة في المزج",
    "events.blend.top": "الطرف العلوي",
    "events.blend.bottom": "الطرف السفلي",
    "events.blend.help": "الأوزان مشتركة بين المشاركين في هذا المشهد. يوقف التلاشي الشفافية مؤقتًا ويستعيدها بعد Fade In. تحدد الأولوية الطبقة العلوية.",
    "events.description.EVENT_BLEND_ALPHA": "يضبط وزني الشفافية العلوي والسفلي المشتركين لهذا المشهد."
  }
};
