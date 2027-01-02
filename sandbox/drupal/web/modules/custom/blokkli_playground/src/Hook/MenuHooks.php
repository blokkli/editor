<?php

declare(strict_types=1);

namespace Drupal\blokkli_playground\Hook;

use Drupal\Core\Access\AccessResult;
use Drupal\Core\Access\AccessResultInterface;
use Drupal\Core\Hook\Attribute\Hook;
use Drupal\Core\Session\AccountInterface;
use Drupal\menu_link_content\MenuLinkContentInterface;
use Drupal\system\MenuInterface;

/**
 * Lets the frontend load the main menu, its links and the admin menu.
 *
 * GraphQL returns a menu only to users who may view it, which Drupal allows
 * only with "administer menu". The frontend renders the main menu in its
 * header, and the administration menu in the toolbar (vuepal). The links
 * themselves are still checked for access.
 */
final class MenuHooks {

  /**
   * Implements hook_ENTITY_TYPE_access() for menu.
   */
  #[Hook('menu_access')]
  public function access(MenuInterface $menu, string $operation, AccountInterface $account): AccessResultInterface {
    if ($operation !== 'view') {
      return AccessResult::neutral();
    }
    return match ($menu->id()) {
      'main' => AccessResult::allowed(),
      'admin' => AccessResult::allowedIfHasPermission($account, 'access toolbar'),
      default => AccessResult::neutral(),
    };
  }

  /**
   * Implements hook_ENTITY_TYPE_access() for menu_link_content.
   *
   * The main menu's links in GraphQL (MenuLink.content), for their
   * translations: a link isn't shown in a language it has none in
   * (sandbox/frontend/app/utils/menu.ts). Drupal lets only "administer menu"
   * view a link entity.
   */
  #[Hook('menu_link_content_access')]
  public function linkAccess(MenuLinkContentInterface $link, string $operation, AccountInterface $account): AccessResultInterface {
    return $operation === 'view' && $link->getMenuName() === 'main'
      ? AccessResult::allowed()->addCacheableDependency($link)
      : AccessResult::neutral();
  }

}
