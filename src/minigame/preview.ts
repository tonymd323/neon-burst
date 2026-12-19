import { bootstrapWeChatMinigame } from './bootstrap';
import { leadGuide } from '../render/leadGuide';
import { WxPracticeDeck } from './wxPracticeDeck';
import { WX_SOCIAL, WxSocial } from './wxSocial';
import { enablePrivateWxStorage } from './wxStorage';

enablePrivateWxStorage();
bootstrapWeChatMinigame({
  PracticeDeck: WxPracticeDeck,
  leadGuide,
  social: WX_SOCIAL ? new WxSocial() : undefined,
});
